import assert from "node:assert/strict";
import test from "node:test";
import { startArena } from "./helpers/arena-api.js";

/** Arena is for 16 and over, and nothing is scored before it starts (owner, 28 December 2026). */
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();
const terms = (more: object = {}) => ({
  ruleSet: "PUSH_UPS_60_SECONDS_V1",
  amount: null,
  startsAt: tomorrow(),
  place: null,
  over16: true,
  ...more,
});

test("a Gladiator card, a challenge and an open post each need the 16+ certification", async () => {
  const arena = await startArena();
  try {
    const ana = await arena.athlete("age_ana", []);
    const bo = await arena.athlete("age_bo");
    const join = (more: object) =>
      arena.call(ana, "/v1/arena/enrollment", "PUT", {
        privateConsent: true,
        sports: ["BOXING"],
        ...more,
      });
    assert.equal((await join({})).status, 400);
    assert.equal((await join({ over16: false })).status, 400);
    assert.equal((await join({ over16: true })).status, 200);

    for (const [path, body] of [
      ["/v1/arena/challenges", terms({ username: bo.username })],
      ["/v1/arena/open", terms({ audience: "EVERYONE" })],
    ] as const) {
      const { over16: _, ...unsure } = body;
      assert.equal((await arena.call(ana, path, "POST", unsure)).status, 400, path);
      assert.equal((await arena.call(ana, path, "POST", body)).status, 201, path);
    }

    // Their own birth date says otherwise: the tick box does not overrule it.
    const kid = await arena.athlete("age_kid");
    const invited = await arena.read<{ id: string }>(
      ana,
      "/v1/arena/challenges",
      "POST",
      terms({ username: kid.username }),
    );
    await arena.db.arenaAthletePassport.create({
      data: { userId: kid.userId, birthDate: new Date(Date.now() - 15 * 365 * 86_400_000) },
    });
    for (const [path, method, body] of [
      ["/v1/arena/enrollment", "PUT", { privateConsent: true, over16: true, sports: ["RUNNING"] }],
      ["/v1/arena/challenges", "POST", terms({ username: bo.username })],
      ["/v1/arena/open", "POST", terms({ audience: "EVERYONE" })],
    ] as const) {
      assert.equal((await arena.call(kid, path, method, body)).status, 403, path);
    }
    // Saying yes to someone else's challenge is playing too.
    const yes = await arena.call(kid, `/v1/arena/challenges/${invited.id}/accept`, "POST");
    assert.equal(yes.status, 403);
  } finally {
    await arena.close();
  }
});

test("no score can be written before the challenge starts", async () => {
  const arena = await startArena();
  try {
    const ana = await arena.athlete("start_ana");
    const bo = await arena.athlete("start_bo");
    const { id } = await arena.read<{ id: string }>(
      ana,
      "/v1/arena/challenges",
      "POST",
      terms({ username: bo.username }),
    );
    await arena.read(bo, `/v1/arena/challenges/${id}/accept`, "POST");
    const score = () =>
      arena.call(ana, `/v1/arena/challenges/${id}/results`, "POST", {
        challengerScore: 30,
        challengedScore: 20,
      });
    assert.equal((await score()).status, 409);
    await arena.db.arenaChallenge.update({ where: { id }, data: { startsAt: new Date() } });
    assert.equal((await score()).status, 200);
  } finally {
    await arena.close();
  }
});
