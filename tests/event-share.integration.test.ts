import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, type PrismaClient } from "@hooma/database";
import { EventShareService } from "../apps/api/src/modules/events/application/event-share.service.js";
import { PrismaEventShareRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event-share.repository.js";

const db: PrismaClient = getDatabaseClient();
const code = (expected: string) => (error: unknown) =>
  error instanceof Error && "code" in error && error.code === expected;

async function fixture() {
  const [creator, player, stranger] = await Promise.all(
    [0, 1, 2].map(() => db.user.create({ data: {} })),
  );
  const game = (
    visibility: "OPEN" | "PRIVATE",
    capacity: number | null = 2,
    venueName: string | null = "Corner pitch",
  ) =>
    db.event.create({
      data: {
        createdByUserId: creator!.id,
        type: "PLAY",
        title: `Share ${visibility}`,
        startsAt: new Date(Date.now() + 86_400_000),
        timezone: "Africa/Tunis",
        venueName,
        address: "12 Secret Street",
        capacity,
        playDetails: {
          create: {
            pitchType: "FIVE_A_SIDE",
            skillLevel: "MIXED",
            format: "FIVE_V_FIVE",
            visibility,
          },
        },
        rsvps: { create: [{ userId: player!.id, status: "CONFIRMED" }] },
      },
    });
  const service = new EventShareService(
    new PrismaEventShareRepository(db),
    async (userId, access) => access.createdByUserId === userId,
  );
  return { creator: creator!, player: player!, stranger: stranger!, game, service };
}

test("an open game's link previews safely, stays hidden once revoked, and stores only a hash", async () => {
  const f = await fixture();
  const open = await f.game("OPEN");
  const created = await f.service.createShare(f.player.id, open.id);
  assert.match(created.path, /^\/events\/shared\/.{32,}$/);
  const stored = await db.eventShare.findMany({ where: { eventId: open.id } });
  assert.equal(stored.length, 1);
  assert.ok(!JSON.stringify(stored).includes(created.token), "raw token never stored");

  const preview = await f.service.getSharedGame(created.token);
  assert.equal(preview.eventId, open.id);
  assert.equal(preview.canJoin, true);
  assert.equal(preview.spotsLeft, 1);
  const flat = JSON.stringify(preview);
  assert.ok(!flat.includes("12 Secret Street") && !flat.includes(f.creator.id));

  const second = await f.service.createShare(f.creator.id, open.id);
  await assert.rejects(f.service.getSharedGame(created.token), code("EVENT_SHARE_NOT_FOUND"));
  assert.equal((await f.service.getSharedGame(second.token)).title, "Share OPEN");
  await f.service.revokeShare(f.creator.id, open.id);
  await assert.rejects(f.service.getSharedGame(second.token), code("EVENT_SHARE_NOT_FOUND"));
  assert.equal((await f.service.getShareStatus(f.creator.id, open.id)).active, false);
});

test("an invite-only game can be shared only by its organiser and never reveals the game id", async () => {
  const f = await fixture();
  const hidden = await f.game("PRIVATE");
  await assert.rejects(
    f.service.createShare(f.player.id, hidden.id),
    code("EVENT_SHARE_FORBIDDEN"),
  );
  await assert.rejects(
    f.service.createShare(f.stranger.id, hidden.id),
    code("EVENT_SHARE_FORBIDDEN"),
  );
  const created = await f.service.createShare(f.creator.id, hidden.id);
  const preview = await f.service.getSharedGame(created.token);
  assert.equal(preview.inviteOnly, true);
  assert.equal(preview.eventId, null);
  assert.equal(preview.canJoin, false);
});

test("a stranger cannot share an open game, and a cancelled game cannot be shared", async () => {
  const f = await fixture();
  const open = await f.game("OPEN");
  await assert.rejects(
    f.service.createShare(f.stranger.id, open.id),
    code("EVENT_SHARE_FORBIDDEN"),
  );
  await db.event.update({ where: { id: open.id }, data: { status: "CANCELLED" } });
  await assert.rejects(f.service.createShare(f.creator.id, open.id), code("EVENT_NOT_ACTIVE"));
});

test("a game without a location name never puts its exact address on the public card", async () => {
  const f = await fixture();
  for (const visibility of ["OPEN", "PRIVATE"] as const) {
    const game = await f.game(visibility, 2, null);
    const { token } = await f.service.createShare(f.creator.id, game.id);
    const preview = await f.service.getSharedGame(token);
    assert.equal(preview.placeName, null);
    assert.ok(!JSON.stringify(preview).includes("12 Secret Street"));
  }
});
