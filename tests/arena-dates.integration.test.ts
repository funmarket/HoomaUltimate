import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { removeExpiredArenaChallenges } from "../apps/worker/src/arena/arena-expired.js";
import { startArena, type Athlete } from "./helpers/arena-api.js";

let arena: Awaited<ReturnType<typeof startArena>>;
let ana: Athlete;
let ben: Athlete;
before(async () => {
  arena = await startArena();
  [ana, ben] = await Promise.all(["ana", "ben"].map((name) => arena.athlete(name)));
});
after(() => arena.close());

const path = "/v1/arena/challenges";
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);
const terms = (more: object = {}) => ({
  over16: true,
  ruleSet: "PUSH_UPS_60_SECONDS_V1",
  amount: null,
  startsAt: inHours(48).toISOString(),
  place: null,
  ...more,
});
const status = async (who: Athlete, route: string, body?: unknown) =>
  (await arena.call(who, `${path}${route}`, "POST", body)).status;
const see = (id: string) => arena.read<ArenaChallenge>(ana, `${path}/${id}`);
const invite = (more?: object) =>
  arena.read<ArenaChallenge>(ana, path, "POST", { username: ben.username, ...terms(more) });
async function agreed() {
  const { id } = await invite();
  assert.equal(await status(ben, `/${id}/accept`), 200);
  return id;
}
const started = (id: string, hoursAgo: number) =>
  arena.db.arenaChallenge.update({ where: { id }, data: { startsAt: inHours(-hoursAgo) } });
const there = async (id: string) => !!(await arena.db.arenaChallenge.findUnique({ where: { id } }));

test("no challenge or open post can be made without an exact time", async () => {
  for (const startsAt of [null, undefined]) {
    assert.equal(await status(ana, "", { username: ben.username, ...terms({ startsAt }) }), 400);
    assert.equal(
      await status(ana, "/../open", { audience: "EVERYONE", ...terms({ startsAt }) }),
      400,
    );
  }
  const { id } = await invite();
  assert.equal(await status(ben, `/${id}/counter`, { startsAt: null, place: "The lake" }), 400);
});

test("what never happened is removed once its time has passed", async () => {
  const unanswered = (await invite()).id;
  const declined = (await invite()).id;
  assert.equal(await status(ben, `/${declined}/decline`), 200);
  const silent = await agreed();
  const playing = await agreed();
  const scored = await agreed();
  const later = await agreed();
  const post = await arena.read<{ id: string }>(ana, "/v1/arena/open", "POST", {
    audience: "EVERYONE",
    ...terms(),
  });
  for (const [id, hoursAgo] of [
    [unanswered, 1],
    [declined, 1],
    [silent, 25],
    [playing, 23],
  ] as const)
    await started(id, hoursAgo);
  await started(scored, 1);
  assert.equal(
    await status(ana, `/${scored}/results`, { challengerScore: 9, challengedScore: 3 }),
    200,
  );
  await started(scored, 25);
  await arena.db.arenaOpenChallenge.update({
    where: { id: post.id },
    data: { startsAt: inHours(-1) },
  });

  await removeExpiredArenaChallenges(arena.db);

  assert.deepEqual(await Promise.all([unanswered, declined, silent].map(there)), [
    false,
    false,
    false,
  ]);
  assert.deepEqual(await Promise.all([playing, scored, later].map(there)), [true, true, true]);
  assert.equal(await arena.db.arenaOpenChallenge.count({ where: { id: post.id } }), 0);
});

test("once accepted, either Gladiator proposes another time and the other agrees", async () => {
  const id = await agreed();
  const before = (await see(id)).startsAt;
  const startsAt = inHours(72).toISOString();
  assert.equal(await status(ana, `/${id}/time`, { startsAt: inHours(-1).toISOString() }), 400);
  assert.equal(await status(ben, `/${id}/time`, { startsAt }), 200);
  assert.partialDeepStrictEqual(await see(id), {
    startsAt: before,
    settle: { startsAt, proposedByRole: "CHALLENGED" },
  });
  assert.equal(await status(ben, `/${id}/time/accept`, { startsAt }), 409, "not your own");
  assert.equal(
    await status(ana, `/${id}/time/accept`, { startsAt: inHours(90).toISOString() }),
    409,
    "only the time that was proposed",
  );
  assert.equal(await status(ana, `/${id}/time/accept`, { startsAt }), 200);
  assert.partialDeepStrictEqual(await see(id), { status: "ACCEPTED", startsAt, settle: null });

  assert.equal(await status(ana, `/${id}/time`, { startsAt: inHours(96).toISOString() }), 200);
  assert.equal(await status(ben, `/${id}/time/refuse`), 200);
  assert.partialDeepStrictEqual(await see(id), { startsAt, settle: null });

  const invitation = (await invite()).id;
  assert.equal(await status(ana, `/${invitation}/time`, { startsAt }), 409, "not agreed yet");
});
