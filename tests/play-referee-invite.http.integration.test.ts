import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const db = getDatabaseClient();

async function harness(t: test.TestContext) {
  const config = loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: randomUUID(),
  });
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const gameIds: string[] = [];
  t.after(async () => {
    await db.officiatingMatch.deleteMany({ where: { playEventId: { in: gameIds } } });
    await db.eventRsvp.deleteMany({ where: { eventId: { in: gameIds } } });
    await db.event.deleteMany({ where: { id: { in: gameIds } } });
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  type Session = { username: string; cookie: string; userId: string };
  const call = (path: string, session?: Session, method = "GET", body?: unknown) =>
    fetch(`${origin}/api/${path}`, {
      method,
      headers: {
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
        ...(session ? { cookie: session.cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  async function register(username: string): Promise<Session> {
    const res = await call("public/v1/auth/register", undefined, "POST", {
      loginUsername: username,
      displayUsername: username,
      displayName: "Person",
      password: randomUUID(),
    });
    assert.equal(res.status, 201, await res.clone().text());
    const cookie = res.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const { userId } = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: username.toLowerCase() },
    });
    return { username: username.toLowerCase(), cookie, userId };
  }
  async function publish(organizer: Session, refereeUsername: string) {
    const title = `Invite ${randomUUID().slice(0, 8)}`;
    const res = await call("v1/events", organizer, "POST", {
      type: "PLAY",
      address: "1 Test Street, Tunis",
      title,
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      timezone: "UTC",
      play: {
        pitchType: "FIVE_A_SIDE",
        format: "FIVE_V_FIVE",
        visibility: "PRIVATE",
        refereeUsername,
      },
    });
    assert.equal(res.status, 201, await res.clone().text());
    const game = await db.event.findFirstOrThrow({ where: { title } });
    gameIds.push(game.id);
    return { id: game.id, title };
  }
  const invitePath = (eventId: string) => `v1/events/${eventId}/referee/invite`;
  async function copyLink(organizer: Session, eventId: string) {
    const status = await call(invitePath(eventId), organizer);
    assert.equal(status.status, 200, await status.clone().text());
    assert.equal(status.headers.get("cache-control"), "private, no-store");
    const { invite } = await status.json();
    assert.ok(invite, "the organizer has an open invite");
    const res = await call(`${invitePath(eventId)}/link`, organizer, "POST");
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    const { path } = await res.json();
    assert.match(path, /^\/referee-invite#[^/?]+$/);
    return { handle: invite.handle, path, token: path.split("#")[1] as string };
  }
  const preview = async (token: string) => {
    const res = await call("public/v1/referee-invites/preview", undefined, "POST", { token });
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    return res.json();
  };
  const claim = (session: Session | undefined, token: string) =>
    call("v1/referee-invites/claim", session, "POST", { token });
  const appointments = (eventId: string) =>
    db.officiatingAssignment.findMany({
      where: { officiatingMatch: { playEventId: eventId } },
      select: { status: true, officialUserId: true, appointedByUserId: true },
      orderBy: { createdAt: "asc" },
    });
  return { call, register, publish, copyLink, preview, claim, appointments, invitePath };
}

const errorCode = async (res: Response) => (await res.json()).error?.code;

test("an unknown handle publishes with an invite link that only that handle can claim", async (t) => {
  const h = await harness(t);
  const suffix = randomUUID().slice(0, 8);
  const organizer = await h.register(`inv_org_${suffix}`);
  const other = await h.register(`inv_other_${suffix}`);
  const handle = `inv_sam_${suffix}`;

  const game = await h.publish(organizer, `@${handle.toUpperCase()}`);
  assert.deepEqual(await h.appointments(game.id), [], "nobody is appointed yet");

  // Copy after reload: a fresh link each time, earlier ones keep working, nothing else is created.
  const first = await h.copyLink(organizer, game.id);
  const second = await h.copyLink(organizer, game.id);
  assert.notEqual(second.path, first.path);
  assert.equal(first.handle, handle);
  assert.equal(await db.event.count({ where: { title: game.title } }), 1);
  const rows = await db.officiatingRefereeInvite.findMany({
    where: { officiatingMatch: { playEventId: game.id } },
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.tokenHashes.length, 2);
  const secretPart = first.token.split(".")[1] as string;
  assert.ok(!JSON.stringify(rows).includes(secretPart), "the raw token is not stored");
  assert.deepEqual(await h.preview(second.token), { status: "OPEN", handle });

  assert.equal((await h.call(h.invitePath(game.id), other)).status, 403);
  assert.equal((await h.call(h.invitePath(game.id))).status, 401);
  assert.equal((await h.call(`${h.invitePath(game.id)}/link`, other, "POST")).status, 403);

  // Signed out: the handle only, no match details.
  assert.deepEqual(await h.preview(first.token), { status: "OPEN", handle });
  const forged = `${first.token.split(".")[0]}.${"A".repeat(secretPart.length)}`;
  assert.deepEqual(await h.preview(forged), { status: "UNAVAILABLE" });
  assert.equal((await h.claim(undefined, first.token)).status, 401);
  assert.equal((await h.claim(organizer, forged)).status, 410);

  // A different handle cannot claim, and sees nothing of the private match.
  const wrong = await h.claim(other, first.token);
  assert.equal(wrong.status, 403);
  assert.equal(await errorCode(wrong), "OFFICIATING_INVITE_WRONG_ACCOUNT");
  assert.deepEqual(await h.appointments(game.id), []);

  // Sign up with the exact handle, return, claim twice at once: one pending appointment.
  const sam = await h.register(handle);
  assert.deepEqual(await h.appointments(game.id), [], "sign-up alone appoints nobody");
  const claims = await Promise.all([h.claim(sam, first.token), h.claim(sam, first.token)]);
  for (const res of claims) {
    assert.equal(res.status, 200, await res.clone().text());
    assert.deepEqual(await res.json(), { eventId: game.id });
  }
  const pending = [
    { status: "PENDING", officialUserId: sam.userId, appointedByUserId: organizer.userId },
  ];
  assert.deepEqual(await h.appointments(game.id), pending);
  assert.equal((await h.claim(other, first.token)).status, 410, "a claimed link is spent");
  assert.equal((await h.call(`v1/events/${game.id}/referee`, other)).status, 404);
  assert.equal(
    (await (await h.call(h.invitePath(game.id), organizer)).json()).invite,
    null,
    "there is nothing left to copy",
  );

  // Explicit acceptance through the normal referee flow, then reopening resumes it.
  const board = await h.call(`v1/events/${game.id}/referee`, sam);
  assert.equal(board.status, 200, await board.clone().text());
  const accepted = await h.call(`v1/events/${game.id}/referee/appointment/response`, sam, "POST", {
    decision: "ACCEPT",
    expectedRevision: (await board.json()).revision,
  });
  assert.equal(accepted.status, 200, await accepted.clone().text());
  assert.equal((await h.claim(sam, first.token)).status, 200);
  assert.deepEqual(await h.appointments(game.id), [{ ...pending[0], status: "ACTIVE" }]);
});

test("an invite dies at kickoff, when the referee is replaced, and when revoked", async (t) => {
  const h = await harness(t);
  const suffix = randomUUID().slice(0, 8);
  const organizer = await h.register(`dead_org_${suffix}`);
  const board = async (eventId: string) =>
    (await h.call(`v1/events/${eventId}/referee`, organizer)).json();
  async function dead(token: string, handle: string) {
    const claimant = await h.register(handle);
    const res = await h.claim(claimant, token);
    assert.equal(res.status, 410, await res.clone().text());
    assert.deepEqual(await h.preview(token), { status: "UNAVAILABLE" });
  }

  const late = await h.publish(organizer, `late_${suffix}`);
  const lateLink = await h.copyLink(organizer, late.id);
  await db.event.update({
    where: { id: late.id },
    data: { startsAt: new Date(Date.now() - 1000) },
  });
  await dead(lateLink.token, `late_${suffix}`);
  assert.deepEqual(await h.appointments(late.id), []);

  // Replaced: the organizer officiates instead.
  const replaced = await h.publish(organizer, `repl_${suffix}`);
  const replacedLink = await h.copyLink(organizer, replaced.id);
  const activated = await h.call(`v1/events/${replaced.id}/referee/activation`, organizer, "PUT", {
    enabled: true,
    expectedRevision: (await board(replaced.id)).revision,
  });
  assert.equal(activated.status, 200, await activated.clone().text());
  const self = await h.call(`v1/events/${replaced.id}/referee/appointment`, organizer, "POST", {
    mode: "SELF",
    expectedRevision: (await activated.json()).revision,
  });
  assert.equal(self.status, 200, await self.clone().text());
  await dead(replacedLink.token, `repl_${suffix}`);

  // Revoked before anyone claimed it.
  const revoked = await h.publish(organizer, `gone_${suffix}`);
  const revokedLink = await h.copyLink(organizer, revoked.id);
  const revoke = await h.call(
    `v1/events/${revoked.id}/referee/appointment/revoke`,
    organizer,
    "POST",
    { expectedRevision: (await board(revoked.id)).revision },
  );
  assert.equal(revoke.status, 200, await revoke.clone().text());
  await dead(revokedLink.token, `gone_${suffix}`);

  // Revoked after the claim: the rightful claimant cannot resume it.
  const after = await h.publish(organizer, `aft_${suffix}`);
  const afterLink = await h.copyLink(organizer, after.id);
  const claimant = await h.register(`aft_${suffix}`);
  assert.equal((await h.claim(claimant, afterLink.token)).status, 200);
  const revokeClaimed = await h.call(
    `v1/events/${after.id}/referee/appointment/revoke`,
    organizer,
    "POST",
    { expectedRevision: (await board(after.id)).revision },
  );
  assert.equal(revokeClaimed.status, 200, await revokeClaimed.clone().text());
  assert.equal((await h.claim(claimant, afterLink.token)).status, 410);
  assert.equal((await h.appointments(after.id)).length, 1);
});

test("a disabled account cannot claim an invite", async (t) => {
  const h = await harness(t);
  const suffix = randomUUID().slice(0, 8);
  const organizer = await h.register(`off_org_${suffix}`);
  const game = await h.publish(organizer, `off_${suffix}`);
  const link = await h.copyLink(organizer, game.id);
  const claimant = await h.register(`off_${suffix}`);
  const sanction = await db.userSanction.create({
    data: {
      actorUserId: organizer.userId,
      targetUserId: claimant.userId,
      actionType: "ACCOUNT_DISABLED",
      reason: "Integration test",
    },
  });
  t.after(() => db.userSanction.delete({ where: { id: sanction.id } }));
  const refused = await h.claim(claimant, link.token);
  assert.ok([401, 403, 422].includes(refused.status), await refused.clone().text());
  assert.deepEqual(await h.appointments(game.id), []);
});
