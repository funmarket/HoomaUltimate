import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

/** Every challenge has an exact time: two days from now unless a test says otherwise. */
const later = new Date(Date.now() + 2 * 86_400_000).toISOString();

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();
const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
const json = { "content-type": "application/json", origin: config.WEB_ORIGIN };
const suffix = randomUUID().slice(0, 8);
let base = "";

type Athlete = { cookie: string; username: string; userId: string };
type Page = { items: Array<Record<string, unknown>>; nextCursor: string | null };

before(async () => {
  if (!server.listening) await new Promise<void>((done) => server.once("listening", done));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  base = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  await db.user.deleteMany({ where: { presentation: { username: { endsWith: suffix } } } });
  server.close();
});

function call(cookie: string | null, path: string, method = "GET", body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: { ...json, ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function athlete(name: string, sports: readonly string[] = []): Promise<Athlete> {
  const username = `${name}_${suffix}`;
  const response = await call(null, "/api/public/v1/auth/register", "POST", {
    loginUsername: username,
    password: "correct horse battery staple",
    displayUsername: username,
    displayName: `Athlete ${name}`,
  });
  assert.equal(response.status, 201, await response.clone().text());
  const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
  if (sports.length) await save(cookie, sports);
  const { userId } = await db.userPresentation.findUniqueOrThrow({ where: { username } });
  return { cookie, username, userId };
}

async function save(cookie: string, sports: readonly string[]) {
  const body = { privateConsent: true, over16: true, nickname: "Lion", sports };
  const response = await call(cookie, "/api/v1/arena/enrollment", "PUT", body);
  assert.equal(response.status, 200, await response.clone().text());
}
const shown = async (cookie: string) =>
  ((await (await call(cookie, "/api/v1/arena/enrollment")).json()) as { shown: boolean }).shown;
const show = (cookie: string, value: unknown) =>
  call(cookie, "/api/v1/arena/enrollment/shown", "PUT", { shown: value });
/** Every listed athlete of this run, over all pages. */
async function listed(sport?: string, q?: string) {
  const items: Page["items"] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({
      ...(sport && { sport }),
      ...(q && { q }),
      ...(cursor && { cursor }),
    });
    const response = await call(null, `/api/public/v1/arena/athletes?${query}`);
    assert.equal(response.status, 200, await response.clone().text());
    const page = (await response.json()) as Page;
    assert.ok(page.items.length <= 24);
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items.filter((item) => String(item.username).endsWith(suffix));
}

test("an athlete is shown only after choosing it, and leaving Arena hides them", async () => {
  const [ana, bo, none] = await Promise.all([
    athlete("ana", ["RUNNING"]),
    athlete("bo", ["BOXING", "RUNNING"]),
    athlete("none"),
  ]);
  assert.equal(await shown(ana.cookie), false);
  assert.deepEqual(await listed(), []);
  assert.equal((await show(ana.cookie, "yes")).status, 400);
  assert.equal((await show(none.cookie, true)).status, 409);
  assert.equal(await shown(none.cookie), false);
  assert.equal((await call(null, "/api/v1/arena/enrollment/shown", "PUT", {})).status, 401);

  assert.equal((await show(ana.cookie, true)).status, 200);
  assert.equal(await shown(ana.cookie), true);
  assert.equal(await shown(bo.cookie), false, "nobody else changed");
  assert.deepEqual(await listed(), [
    {
      username: ana.username,
      displayName: "Athlete ana",
      photoUrl: null,
      nickname: "Lion",
      sports: ["RUNNING"],
      passportOpen: false,
      cardOpen: true,
    },
  ]);

  await save(ana.cookie, ["RUNNING", "TENNIS"]);
  assert.equal(await shown(ana.cookie), true, "changing sports keeps the choice");
  assert.equal((await show(bo.cookie, true)).status, 200);
  assert.deepEqual(
    (await listed("BOXING")).map((item) => item.username),
    [bo.username],
  );
  assert.equal((await call(null, "/api/public/v1/arena/athletes?sport=CHESS")).status, 400);

  await db.userSanction.create({
    data: {
      targetUserId: bo.userId,
      actorUserId: ana.userId,
      actionType: "RED_CARD_BAN",
      reason: "test",
    },
  });
  assert.deepEqual(await listed("BOXING"), [], "a banned member is not shown");
  await db.userSanction.deleteMany({ where: { targetUserId: bo.userId } });

  assert.equal((await show(bo.cookie, false)).status, 200);
  assert.equal((await call(ana.cookie, "/api/v1/arena/enrollment", "DELETE")).status, 200);
  assert.deepEqual(await listed(), []);
  await save(ana.cookie, ["RUNNING"]);
  assert.equal(await shown(ana.cookie), false, "coming back starts hidden");
});

test("athletes who chose at the same instant are each listed once", async () => {
  const shownAt = new Date();
  const names = Array.from({ length: 30 }, (_, index) => `many${index}_${suffix}`);
  for (const username of names) {
    await db.user.create({
      data: {
        presentation: { create: { username, displayName: username } },
        arenaEnrollment: { create: { shownAt, sports: { create: { sport: "SWIMMING" } } } },
      },
    });
  }
  const found = (await listed("SWIMMING")).map((item) => String(item.username));
  assert.deepEqual([...found].sort(), [...names].sort());
  const broken = await call(null, "/api/public/v1/arena/athletes?cursor=nonsense");
  assert.deepEqual(await broken.json(), { items: [], nextCursor: null });
});

test("a challenge is public only when both athletes chose it", async () => {
  const [cleo, dan, eve] = await Promise.all([
    athlete("cleo", ["GYM_FITNESS"]),
    athlete("dan", ["GYM_FITNESS"]),
    athlete("eve", ["GYM_FITNESS"]),
  ]);
  const path = "/api/v1/arena/challenges";
  async function send(visibility?: string, place: string | null = null) {
    const response = await call(cleo.cookie, path, "POST", {
      username: dan.username,
      over16: true,
      ruleSet: "PULL_UPS_V1",
      amount: null,
      startsAt: later,
      place,
      ...(visibility && { visibility }),
    });
    assert.equal(response.status, 201, await response.clone().text());
    return (await response.json()) as { id: string; visibility: string };
  }
  const answer = async (cookie: string, id: string, action: string, body?: unknown) => {
    const response = await call(cookie, `${path}/${id}/${action}`, "POST", body);
    const value = (await response.json()) as { id: string; visibility: string };
    return { ...value, status: response.status };
  };

  assert.equal((await send()).visibility, "PRIVATE");
  const [first] = await db.arenaChallenge.findMany({ where: { challengerUserId: cleo.userId } });
  assert.ok(first);
  await answer(cleo.cookie, first.id, "cancel");

  for (const [sent, accepted, result] of [
    ["PUBLIC", { visibility: "PUBLIC" }, "PUBLIC"],
    ["PUBLIC", { visibility: "PRIVATE" }, "PRIVATE"],
    // An open app from before this choice accepts without saying anything.
    ["PUBLIC", undefined, "PRIVATE"],
    ["PRIVATE", { visibility: "PUBLIC" }, "PRIVATE"],
  ] as const) {
    const { id, visibility } = await send(sent);
    assert.equal(visibility, sent);
    const reply = await answer(dan.cookie, id, "accept", accepted);
    assert.equal(reply.status, 200);
    assert.equal(reply.visibility, result, `${sent} ${JSON.stringify(accepted)}`);
  }

  const offered = await send("PUBLIC");
  const countered = await answer(dan.cookie, offered.id, "counter", {
    startsAt: later,
    place: "Gym",
  });
  assert.equal(countered.visibility, "PUBLIC", "another time keeps what was chosen");
  assert.equal(
    (await answer(cleo.cookie, countered.id, "accept", { visibility: "PUBLIC" })).visibility,
    "PUBLIC",
  );
  assert.equal((await answer(eve.cookie, countered.id, "make-private")).status, 409);
  for (let twice = 0; twice < 2; twice++) {
    const closed = await answer(dan.cookie, countered.id, "make-private");
    assert.deepEqual([closed.status, closed.visibility], [200, "PRIVATE"]);
  }

  const isPublic = () =>
    db.arenaChallenge.count({ where: { challengerUserId: cleo.userId, visibility: "PUBLIC" } });
  assert.equal(await isPublic(), 1 + 1, "one accepted, one answered with another time");
  await call(dan.cookie, "/api/v1/arena/enrollment", "DELETE");
  assert.equal(await isPublic(), 0, "leaving Arena closes them for good");
});

test("everyone sees a public challenge and its confirmed result, and nothing else", async () => {
  const [fay, gus] = await Promise.all([
    athlete("fay", ["RUNNING", "BOXING"]),
    athlete("gus", ["RUNNING", "BOXING"]),
  ]);
  const path = "/api/v1/arena/challenges";
  const post = async (cookie: string, route: string, body?: unknown) => {
    const response = await call(cookie, `${path}${route}`, "POST", body);
    assert.ok(response.ok, await response.clone().text());
    return (await response.json()) as { id: string };
  };
  const cards = async (query = "") => {
    const response = await call(null, `/api/public/v1/arena/challenges${query}`);
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(response.headers.get("cache-control"), "no-store");
    return ((await response.json()) as Page).items.filter((item) =>
      JSON.stringify(item).includes(suffix),
    );
  };
  const person = (name: string) => ({
    username: `${name}_${suffix}`,
    displayName: `Athlete ${name}`,
    photoUrl: null,
    nickname: "Lion",
    // Neither of the two shows a card.
    cardOpen: false,
  });

  const { id } = await post(fay.cookie, "", {
    username: gus.username,
    over16: true,
    ruleSet: "RUN_V1",
    amount: 5000,
    visibility: "PUBLIC",
    startsAt: later,
    place: "Secret lake",
  });
  assert.deepEqual(await cards(), [], "waiting for an answer");
  await post(gus.cookie, `/${id}/accept`, { visibility: "PUBLIC" });
  const agreed = {
    id,
    ruleSet: "RUN_V1",
    amount: 5000,
    state: "ACCEPTED",
    challenger: person("fay"),
    challenged: person("gus"),
    decidedBy: "ATHLETES",
    startsAt: later,
    resolution: null,
    winner: null,
    result: null,
    tally: null,
    title: null,
    winRule: null,
    rules: [],
  };
  assert.deepEqual(await cards(), [agreed], "no place or member id");

  const report = (cookie: string, challengerScore: number, challengedScore: number) =>
    post(cookie, `/${id}/results`, { challengerScore, challengedScore });
  // A score is taken only once the start has come.
  await db.arenaChallenge.update({ where: { id }, data: { startsAt: new Date() } });
  agreed.startsAt = (
    await db.arenaChallenge.findUniqueOrThrow({ where: { id } })
  ).startsAt.toISOString();
  await report(fay.cookie, 1200, 1300);
  assert.deepEqual(await cards(), [agreed], "an unconfirmed result is nobody else's business");
  // Corrected before it was confirmed: only the last one counts.
  await report(fay.cookie, 1250, 1300);
  await post(gus.cookie, `/${id}/results/answer`, { revision: 2, correct: true });
  const done = {
    ...agreed,
    state: "COMPLETED",
    resolution: "MATCHED_REPORTS",
    winner: "CHALLENGER",
    result: { challengerScore: 1250, challengedScore: 1300 },
  };
  assert.deepEqual(await cards("?ruleSet=RUN_V1"), [done]);
  assert.deepEqual(await cards("?state=COMPLETED"), [done]);
  assert.deepEqual(await cards("?state=ACCEPTED"), []);
  assert.deepEqual(await cards("?ruleSet=SWIM_V1"), []);
  assert.equal((await call(null, "/api/public/v1/arena/challenges?ruleSet=CHESS")).status, 400);

  await db.userSanction.create({
    data: {
      targetUserId: gus.userId,
      actorUserId: fay.userId,
      actionType: "RED_CARD_BAN",
      reason: "test",
    },
  });
  assert.deepEqual(await cards(), [], "not with a banned member on it");
  await db.userSanction.deleteMany({ where: { targetUserId: gus.userId } });

  for (const status of ["DECLINED", "CANCELLED", "EXPIRED", "DISPUTED", "PENDING"] as const) {
    await db.arenaChallenge.update({ where: { id }, data: { status } });
    assert.deepEqual(await cards(), [], status);
  }
  await db.arenaChallenge.update({ where: { id }, data: { status: "COMPLETED" } });
  assert.equal((await cards()).length, 1);
  await db.arenaChallenge.update({ where: { id }, data: { resolution: "NO_RESULT" } });
  assert.deepEqual(await cards(), [], "nothing was decided");
  await db.arenaChallenge.update({ where: { id }, data: { resolution: "MATCHED_REPORTS" } });
  await post(gus.cookie, `/${id}/make-private`);
  assert.deepEqual(await cards(), []);
});

test("public challenges answered at the same instant are each listed once", async () => {
  const [hal, ivy] = await Promise.all([athlete("hal"), athlete("ivy")]);
  const respondedAt = new Date();
  await db.arenaChallenge.createMany({
    data: Array.from({ length: 27 }, () => ({
      sport: "TENNIS" as const,
      ruleSet: "TENNIS_MATCH_V1" as const,
      challengerUserId: hal.userId,
      challengedUserId: ivy.userId,
      pairKey: [hal.userId, ivy.userId].sort().join(":"),
      status: "ACCEPTED" as const,
      visibility: "PUBLIC" as const,
      startsAt: respondedAt,
      expiresAt: respondedAt,
      respondedAt,
    })),
  });
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({
      ruleSet: "TENNIS_MATCH_V1",
      ...(cursor && { cursor }),
    });
    const response = await call(null, `/api/public/v1/arena/challenges?${query}`);
    const page = (await response.json()) as Page;
    assert.ok(page.items.length <= 12);
    seen.push(...page.items.map((item) => String(item.id)));
    cursor = page.nextCursor;
  } while (cursor);
  assert.equal(seen.length, 27);
  assert.equal(new Set(seen).size, 27);
});

test("a search finds shown athletes by name, username or Arena name, and nobody hidden", async () => {
  const [mona, hidden] = await Promise.all([
    athlete("mona", ["RUNNING"]),
    athlete("monahid", ["RUNNING"]),
  ]);
  assert.equal((await show(mona.cookie, true)).status, 200);
  const names = async (q: string, sport?: string) =>
    (await listed(sport, q)).map((item) => item.username);
  assert.deepEqual(await names("athlete MONA"), [mona.username], "by name, in any case");
  assert.deepEqual(await names(mona.username), [mona.username], "by username");
  assert.ok((await names("lio")).includes(mona.username), "by the name they use in Arena");
  assert.deepEqual(await names(hidden.username), [], "hidden stays hidden");
  assert.deepEqual(await names("mona", "BOXING"), [], "together with the sport");
  assert.deepEqual(await names(`nobody-${suffix}`), []);
  assert.equal((await call(null, `/api/public/v1/arena/athletes?q=${"x".repeat(61)}`)).status, 400);
});

test("Ranks order athletes by the share of their public confirmed challenges they won", async () => {
  const names = ["ria", "sam", "tom", "una", "vic"] as const;
  const [ria, sam, tom, una, vic] = await Promise.all(names.map((name) => athlete(name, ["MMA"])));
  assert.ok(ria && sam && tom && una && vic);
  for (const one of [ria, sam, tom, una]) await show(one.cookie, true);
  const played = async (
    [one, other]: readonly [Athlete, Athlete],
    [challengerScore, challengedScore]: readonly [number, number],
    more: {
      ruleSet?: "RUN_V1";
      visibility?: "PRIVATE";
      status?: "DISPUTED";
      resolution?: "NO_RESULT" | "CROWD_VOTE";
      daysAgo?: number;
    } = {},
  ) => {
    const at = new Date(Date.now() - (more.daysAgo ?? 0) * 86_400_000);
    const lead = (challengerScore - challengedScore) * (more.ruleSet ? -1 : 1);
    await db.arenaChallenge.create({
      data: {
        sport: more.ruleSet ? "RUNNING" : "GYM_FITNESS",
        ruleSet: more.ruleSet ?? "PULL_UPS_V1",
        amount: more.ruleSet ? 1000 : null,
        challengerUserId: one.userId,
        challengedUserId: other.userId,
        pairKey: [one.userId, other.userId].sort().join(":"),
        startsAt: at,
        status: more.status ?? "COMPLETED",
        visibility: more.visibility ?? "PUBLIC",
        expiresAt: at,
        respondedAt: at,
        resolvedAt: at,
        resolution: more.resolution ?? "MATCHED_REPORTS",
        winnerUserId: lead === 0 ? null : lead > 0 ? one.userId : other.userId,
      },
    });
  };
  // Sam: 2 of 2. Ria: 2 of 3. Tom: 0 of 4, one of them a draw.
  await played([ria, tom], [20, 10], { daysAgo: 40 });
  await played([tom, ria], [300, 200], { ruleSet: "RUN_V1", daysAgo: 40 });
  await played([ria, sam], [5, 9], { resolution: "CROWD_VOTE" });
  await played([sam, tom], [9, 5], { daysAgo: 40 });
  await played([tom, vic], [7, 7]);
  // None of these count: private, not decided, no result.
  await played([una, sam], [9, 1], { resolution: "NO_RESULT" });
  await played([una, sam], [9, 1], { visibility: "PRIVATE" });
  await played([una, sam], [9, 1], { status: "DISPUTED" });

  const ranks = async (list: string) => {
    const response = await call(null, `/api/public/v1/arena/ranks?list=${list}`);
    assert.equal(response.status, 200, await response.clone().text());
    const { items } = (await response.json()) as Page;
    return items
      .filter((item) => names.some((name) => item.username === `${name}_${suffix}`))
      .map((item) => [String(item.username).slice(0, 3), item.winPercent, item.wins, item.losses]);
  };
  assert.deepEqual(await ranks("top"), [
    ["sam", 100, 2, 0],
    ["ria", 67, 2, 1],
  ]);
  assert.deepEqual(await ranks("rising"), [["sam", 100, 1, 0]], "only the last 30 days");
  assert.deepEqual(await ranks("new"), [["una", null, 0, 0]], "shown, and no public result yet");
  assert.equal((await call(null, "/api/public/v1/arena/ranks?list=best")).status, 400);

  await show(sam.cookie, false);
  assert.deepEqual(await ranks("top"), [["ria", 67, 2, 1]], "who hides leaves the ranks");
});
