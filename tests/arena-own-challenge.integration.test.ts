import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import type {
  ArenaAthlete,
  ArenaChallenge,
  ArenaPublicChallengePage,
  ArenaRanks,
} from "@hooma/contracts/arena";
import { startArena, type Athlete } from "./helpers/arena-api.js";

/** Every challenge has an exact time: two days from now unless a test says otherwise. */
const later = new Date(Date.now() + 2 * 86_400_000).toISOString();

let arena: Awaited<ReturnType<typeof startArena>>;
let ana: Athlete;
let ben: Athlete;
let fans: Athlete[];
before(async () => {
  arena = await startArena();
  [ana, ben] = await Promise.all(["ana", "ben"].map((name) => arena.athlete(name, ["HANDBALL"])));
  fans = await Promise.all(["f1", "f2", "f3"].map((name) => arena.athlete(name, [])));
});
after(() => arena.close());

const path = "/v1/arena/challenges";
const listed = async (id: string) =>
  (await arena.read<ArenaPublicChallengePage>(null, "/public/v1/arena/challenges")).items.find(
    (item) => item.id === id,
  );

test("an own challenge is played by its name, and three reports take it off the public pages", async () => {
  await arena.read(ana, "/v1/arena/enrollment/shown", "PUT", { shown: true });
  const sent = await arena.read<ArenaChallenge>(ana, path, "POST", {
    username: ben.username,
    over16: true,
    ruleSet: "OWN_LONGEST_V1",
    title: "Plank",
    amount: null,
    startsAt: later,
    place: null,
    visibility: "PUBLIC",
  });
  assert.deepEqual([sent.title, sent.sport], ["Plank", "OTHER"]);
  const accept = { visibility: "PUBLIC" };
  await arena.read(ben, `${path}/${sent.id}/accept`, "POST", accept);
  await arena.db.arenaChallenge.update({ where: { id: sent.id }, data: { startsAt: new Date() } });
  await arena.read(ana, `${path}/${sent.id}/results`, "POST", {
    challengerScore: 95,
    challengedScore: 80,
  });
  const over = await arena.read<ArenaChallenge>(ben, `${path}/${sent.id}/results/answer`, "POST", {
    revision: 1,
    correct: true,
  });
  assert.equal(over.winner, "CHALLENGER", "holding longer wins");
  const card = await listed(sent.id);
  assert.equal(card?.title, "Plank");
  assert.deepEqual(
    [card?.challenger.cardOpen, card?.challenged.cardOpen],
    [true, false],
    "only an athlete who shows a card has one to open",
  );

  const report = async (who: Athlete | null) =>
    (await arena.call(who, `${path}/${sent.id}/report`, "POST")).status;
  assert.equal(await report(null), 401);
  assert.equal(await report(ben), 409, "not by the two athletes");
  for (const fan of [fans[0]!, fans[0]!, fans[1]!]) assert.equal(await report(fan), 200);
  assert.ok(await listed(sent.id), "the same member counts once");
  assert.equal(await report(fans[2]!), 200);
  assert.equal(await listed(sent.id), undefined);
  assert.equal((await arena.read<ArenaChallenge>(ben, `${path}/${sent.id}`)).title, "Plank");
  const { items } = await arena.read<ArenaRanks>(null, "/public/v1/arena/ranks");
  const rank = items.find(({ username }) => username === ana.username);
  assert.equal(rank?.wins, 1, "reports never change a result");
});

test("another time keeps the name; a plain challenge has none to report", async () => {
  const own = {
    username: ben.username,
    over16: true,
    ruleSet: "OWN_BEST_V1",
    title: "Arm wrestling",
    amount: null,
    startsAt: later,
    place: null,
  };
  const sent = await arena.read<ArenaChallenge>(ana, path, "POST", own);
  const back = await arena.read<ArenaChallenge>(ben, `${path}/${sent.id}/counter`, "POST", {
    startsAt: later,
    place: "The gym",
  });
  assert.equal(back.title, "Arm wrestling");
  const plain = await arena.read<ArenaChallenge>(ana, path, "POST", {
    ...own,
    over16: true,
    ruleSet: "HANDBALL_MATCH_V1",
    title: null,
    visibility: "PUBLIC",
  });
  await arena.read(ben, `${path}/${plain.id}/accept`, "POST", { visibility: "PUBLIC" });
  const refused = await arena.call(fans[0]!, `${path}/${plain.id}/report`, "POST");
  assert.equal(refused.status, 409);
});

test("a Gladiator card opens by username only while it is shown", async () => {
  const open = (who: Athlete) => arena.call(null, `/public/v1/arena/gladiators/${who.username}`);
  const card = (await (await open(ana)).json()) as ArenaAthlete;
  assert.deepEqual([card.username, card.sports], [ana.username, ["HANDBALL"]]);
  assert.equal((await open(ben)).status, 404);
});

test("rules and an own way to win travel with the challenge, and can be reported", async () => {
  const added = { winRule: "First to pin twice", rules: ["Elbows stay down"] };
  const terms = { amount: null, startsAt: later, place: null, visibility: "PUBLIC" };
  const sent = await arena.read<ArenaChallenge>(ana, path, "POST", {
    username: ben.username,
    over16: true,
    ruleSet: "OWN_BEST_V1",
    title: "Thumb war",
    ...terms,
    ...added,
  });
  assert.deepEqual([sent.winRule, sent.rules], [added.winRule, added.rules]);
  const back = await arena.read<ArenaChallenge>(ben, `${path}/${sent.id}/counter`, "POST", {
    startsAt: later,
    place: "The gym",
  });
  assert.deepEqual([back.winRule, back.rules], [added.winRule, added.rules]);
  await arena.read(ana, `${path}/${back.id}/accept`, "POST", { visibility: "PUBLIC" });
  const card = await listed(back.id);
  assert.deepEqual([card?.winRule, card?.rules], [added.winRule, added.rules]);

  // Rules of the athletes' own words on one of HOOMA's sports can be reported too.
  const match = await arena.read<ArenaChallenge>(ana, path, "POST", {
    username: ben.username,
    over16: true,
    ruleSet: "HANDBALL_MATCH_V1",
    title: null,
    ...terms,
    rules: ["Loser pays the court"],
  });
  await arena.read(ben, `${path}/${match.id}/accept`, "POST", { visibility: "PUBLIC" });
  assert.equal((await arena.call(fans[0]!, `${path}/${match.id}/report`, "POST")).status, 200);

  // A post for anyone keeps them when it becomes a challenge.
  const posted = await arena.read<{ id: string; rules: string[] }>(ana, "/v1/arena/open", "POST", {
    audience: "EVERYONE",
    over16: true,
    ruleSet: "OWN_BEST_V1",
    title: "Staring",
    ...terms,
    ...added,
  });
  assert.deepEqual(posted.rules, added.rules);
  await arena.read(ben, `/v1/arena/open/${posted.id}/take`, "POST");
  const agreed = await arena.read<ArenaChallenge>(
    ana,
    `/v1/arena/open/${posted.id}/choose`,
    "POST",
    { username: ben.username },
  );
  const made = await arena.read<ArenaChallenge>(ben, `${path}/${agreed.id}`);
  assert.deepEqual([made.winRule, made.rules], [added.winRule, added.rules]);
});
