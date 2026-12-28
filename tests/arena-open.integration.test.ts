import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import type { ArenaChallenge, ArenaPublicChallengePage } from "@hooma/contracts/arena";
import type {
  ArenaOpenChallenge,
  ArenaOpenChallengePage,
  ArenaOpenChallengeView,
  ArenaOwnOpenChallenges,
} from "@hooma/contracts/arena-open";
import type { Prisma } from "@hooma/database";
import { createArenaOpenNotificationHandler } from "../apps/worker/src/notifications/arena-open-notification.js";
import { startArena, type Athlete } from "./helpers/arena-api.js";

let arena: Awaited<ReturnType<typeof startArena>>;
let ana: Athlete;
let ben: Athlete;
let cid: Athlete;
let guest: Athlete;
let fans: Athlete[];
before(async () => {
  arena = await startArena();
  [ana, ben, cid] = await Promise.all(["ana", "ben", "cid"].map((name) => arena.athlete(name)));
  [guest, ...fans] = (await Promise.all(
    ["guest", "f1", "f2", "f3"].map((name) => arena.athlete(name, [])),
  )) as [Athlete, ...Athlete[]];
});
after(() => arena.close());

const path = "/v1/arena/open";
const everyone = (id: string) => arena.call(null, `/public/v1/arena/open/${id}`);
const listed = async (id: string) =>
  (await arena.read<ArenaOpenChallengePage>(null, "/public/v1/arena/open")).items.some(
    (item) => item.id === id,
  );
const status = async (who: Athlete | null, route: string, method = "POST", body?: unknown) =>
  (await arena.call(who, `${path}/${route}`, method, body)).status;
const post = (who: Athlete, more: object = {}) =>
  arena.read<ArenaOpenChallenge>(who, path, "POST", {
    audience: "EVERYONE",
    over16: true,
    ruleSet: "RUN_V1",
    amount: 5000,
    title: null,
    decidedBy: "ATHLETES",
    visibility: "PRIVATE",
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    place: "A private courtyard",
    ...more,
  });

test("anyone in Arena can want a posted challenge, and its athlete chooses one", async () => {
  const refused = await arena.call(guest, path, "POST", {});
  assert.equal(refused.status, 400);
  const { id, visibility } = await post(ana);
  assert.equal(visibility, "PUBLIC", "posting to everyone is public");
  assert.ok(await listed(id));
  const seen = await (await everyone(id)).text();
  assert.ok(!seen.includes("courtyard"), "the place waits for the opponent");

  assert.equal(await status(null, `${id}/take`), 401);
  assert.equal(await status(guest, `${id}/take`), 409, "join Arena first");
  assert.equal(await status(ana, `${id}/take`), 409, "never your own");
  for (const who of [ben, ben, cid]) assert.equal(await status(who, `${id}/take`), 200);
  const events = await arena.db.outboxEvent.findMany({ where: { aggregateId: id } });
  assert.equal(events.length, 2, "one notice for each who wants it");
  for (const event of events)
    await createArenaOpenNotificationHandler(arena.db)({
      id: event.id,
      topic: event.topic,
      payload: event.payload as Prisma.JsonValue,
    });
  assert.equal(
    await arena.db.userNotification.count({
      where: { contextId: id, recipientUserId: ana.userId, type: "ARENA_OPEN_TAKEN" },
    }),
    2,
  );

  const own = await arena.read<ArenaOpenChallengeView>(ana, `${path}/${id}`);
  assert.equal(own.role, "OWNER");
  assert.deepEqual(own.takers.map(({ username }) => username).sort(), [ben.username, cid.username]);
  const others = await arena.read<ArenaOpenChallengeView>(ben, `${path}/${id}`);
  assert.deepEqual([others.role, others.takers, others.place], ["TAKER", [], null]);

  assert.equal(await status(ben, `${id}/choose`, "POST", { username: ben.username }), 404);
  assert.equal(await status(ana, `${id}/choose`, "POST", { username: guest.username }), 409);
  const agreed = await arena.read<ArenaChallenge>(ana, `${path}/${id}/choose`, "POST", {
    username: cid.username,
  });
  assert.deepEqual(
    [agreed.status, agreed.visibility, agreed.challenged.username, agreed.place],
    ["ACCEPTED", "PUBLIC", cid.username, "A private courtyard"],
  );
  assert.equal(await status(ana, `${id}/choose`, "POST", { username: ben.username }), 409);
  assert.equal(await listed(id), false);
  assert.equal(((await (await everyone(id)).json()) as ArenaOpenChallenge).open, false);
  const told = await arena.db.outboxEvent.findMany({ where: { aggregateId: agreed.id } });
  assert.deepEqual(
    told.map(({ payload }) => (payload as { type: string; recipientUserId: string }).type),
    ["ARENA_OPEN_CHOSEN"],
  );
  const card = await arena.read<ArenaPublicChallengePage>(null, "/public/v1/arena/challenges");
  assert.ok(card.items.some((item) => item.id === agreed.id));
});

test("the first person to accept a link is the opponent, and only one can be", async () => {
  const { id } = await post(ana, { audience: "LINK", visibility: "PUBLIC" });
  assert.equal(await listed(id), false, "a link is for whoever got it");
  assert.equal((await everyone(id)).status, 200);
  assert.equal(await status(ben, `${id}/take`), 409);
  assert.equal(await status(guest, `${id}/accept`), 409, "join Arena first");
  const race = await Promise.all(
    [ben, cid].map((who) => arena.call(who, `${path}/${id}/accept`, "POST", {})),
  );
  assert.deepEqual(race.map((one) => one.status).sort(), [200, 409]);
  const won = race.find((one) => one.status === 200)!;
  const challenge = (await won.json()) as ArenaChallenge;
  assert.deepEqual(
    [challenge.status, challenge.visibility, challenge.challenger.username],
    ["ACCEPTED", "PRIVATE", ana.username],
    "public only when both say so",
  );
  const mine = await arena.read<ArenaOpenChallengeView>(ana, `${path}/${id}`);
  assert.equal(mine.challengeId, challenge.id);
});

test("a post can be taken down, runs out, and is hidden by three reports", async () => {
  const { id } = await post(ana);
  await arena.read(ben, `${path}/${id}/take`, "POST");
  assert.equal(await status(ben, `${id}/take`, "DELETE"), 200);
  assert.deepEqual((await arena.read<ArenaOpenChallengeView>(ana, `${path}/${id}`)).takers, []);
  assert.equal(await status(ben, id, "DELETE"), 404);
  assert.equal(await status(ana, id, "DELETE"), 200);
  assert.equal(await listed(id), false);

  const late = await post(ana);
  await arena.db.arenaOpenChallenge.update({
    where: { id: late.id },
    data: { expiresAt: new Date() },
  });
  assert.equal(await status(ben, `${late.id}/take`), 409);
  const { posted } = await arena.read<ArenaOwnOpenChallenges>(ana, path);
  assert.ok(!posted.some((one) => [id, late.id].includes(one.id)));

  const named = await post(ana, {
    over16: true,
    ruleSet: "OWN_BEST_V1",
    amount: null,
    title: "Rude words",
  });
  for (const fan of fans) assert.equal(await status(fan, `${named.id}/report`), 200);
  assert.equal(await listed(named.id), false);
  assert.equal((await everyone(named.id)).status, 404);
});

test("leaving Arena takes posts down and steps out of others", async () => {
  const mine = await post(cid);
  const other = await post(ana);
  await arena.read(cid, `${path}/${other.id}/take`, "POST");
  await arena.read(cid, "/v1/arena/enrollment", "DELETE");
  assert.equal(await listed(mine.id), false);
  assert.deepEqual(
    (await arena.read<ArenaOpenChallengeView>(ana, `${path}/${other.id}`)).takers,
    [],
  );
});

test("a live one is for adults, who say when", async () => {
  const live = {
    over16: true,
    decidedBy: "CROWD",
    over16: true,
    ruleSet: "PULL_UPS_V1",
    amount: null,
  };
  const timeless = await arena.call(ana, path, "POST", {
    audience: "EVERYONE",
    title: null,
    place: null,
    ...live,
    startsAt: null,
  });
  assert.equal(timeless.status, 400);
  const { id } = await post(ana, live);
  await arena.db.arenaAthletePassport.create({
    data: { userId: ben.userId, birthDate: new Date(Date.now() - 17 * 365 * 86_400_000) },
  });
  assert.equal(await status(ben, `${id}/take`), 409);
});
