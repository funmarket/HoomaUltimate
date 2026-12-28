import assert from "node:assert/strict";
import test from "node:test";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { openArena } from "./helpers/arena-page";

const athlete = (username: string, displayName: string) => ({
  userId: username,
  username,
  displayName,
  photoUrl: null,
  nickname: null,
  enrolled: true,
});
const me = {
  id: "u1",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
} as never;

const challenge = (change: Partial<ArenaChallenge>) =>
  ({
    id: "c1",
    sport: "RUNNING",
    ruleSet: "RUN_V1",
    amount: 5000,
    title: null,
    decidedBy: "ATHLETES",
    startsAt: "2026-01-01T18:00:00.000Z",
    place: null,
    challenger: athlete("ana", "Ana"),
    challenged: athlete("bo", "Bo"),
    viewerRole: "CHALLENGER",
    status: "ACCEPTED",
    visibility: "PUBLIC",
    settle: null,
    viewerStream: null,
    resolution: null,
    winner: null,
    tally: null,
    resultDueAt: null,
    resultProposals: [],
    expiresAt: "2099-01-01T00:00:00.000Z",
    respondedAt: null,
    cancelledAt: null,
    createdAt: "2030-01-01T00:00:00.000Z",
    ...change,
  }) as ArenaChallenge;
const invited = { viewerRole: "CHALLENGED" as const, status: "PENDING" as const };
const reported = (submittedByRole: "CHALLENGER" | "CHALLENGED") =>
  challenge({
    status: "RESULT_PENDING",
    resultProposals: [
      {
        id: "p1",
        revision: 2,
        submittedByRole,
        status: "PENDING_CONFIRMATION",
        challengerScore: 1500,
        challengedScore: 1600,
        createdAt: "2030-01-02T00:00:00.000Z",
      },
    ],
  });
const tomorrowAt = (hour: number) => {
  const time = new Date();
  time.setDate(time.getDate() + 1);
  time.setHours(hour, 0, 0, 0);
  return time.toISOString();
};

type Sent = { readonly url: string; readonly body: unknown };

/** Arena with one challenge of the member's; `answer` says what each request that writes gets. */
async function open(
  address: string,
  shown: ArenaChallenge | null,
  answer: (sent: Sent, method: string) => unknown = () => undefined,
) {
  const sent: Sent[] = [];
  let now = shown;
  const page = await openArena(me, address, (url, init) => {
    if (init?.method) {
      const one = { url, body: init.body ? JSON.parse(String(init.body)) : null };
      sent.push(one);
      const reply = answer(one, init.method);
      if (reply instanceof Response) return reply;
      if (reply && typeof reply === "object" && "status" in reply) now = reply as ArenaChallenge;
      return reply ?? now;
    }
    if (url.includes("/arena/athletes"))
      return { items: [{ ...athlete("bo", "Bo"), sports: ["RUNNING"] }], nextCursor: null };
    if (url.includes("/public/")) return { items: [], nextCursor: null };
    if (url.endsWith("/arena/open")) return { posted: [], takenIds: [] };
    if (url.endsWith("/challenges")) return { items: now ? [now] : [], nextCursor: null };
    if (url.endsWith("/enrollment"))
      return { enrolled: true, nickname: "Ann", sports: ["BOXING"], updatedAt: null };
    if (url.endsWith("/rivalry")) return { meetings: 0, wins: 0, draws: 0, losses: 0 };
    return now;
  });
  const { view, rtl } = page;
  const tap = async (name: string | RegExp) =>
    rtl.fireEvent.click(await view.findByRole("button", { name }));
  const pick = async (label: string) => rtl.fireEvent.click(await view.findByLabelText(label));
  const type = async (label: string | RegExp, value: string) =>
    rtl.fireEvent.change(await view.findByLabelText(label), { target: { value } });
  const certify = () => pick("I certify that I'm 16 or older");
  const pickTomorrow = async (hour: string) => {
    await tap(/^Tomorrow/);
    await tap(hour);
  };
  return { ...page, sent, tap, pick, type, pickTomorrow, certify };
}

test("a live challenge goes out one question at a time, and opens where it now stands", async () => {
  const created = challenge({ id: "new", status: "PENDING", decidedBy: "CROWD" });
  const { view, rtl, sent, path, tap, pick, pickTomorrow, certify } = await open(
    "/arena/catalogue/run",
    null,
    () => created,
  );
  await tap("CHALLENGE SOMEONE");
  await tap("Pick Bo");
  assert.equal(
    (await view.findByLabelText<HTMLSelectElement>("What's the challenge?")).value,
    "RUN_V1",
  );
  await pick("5 km");
  await tap("Next");
  await pick("The crowd, live");
  assert.equal(view.queryByLabelText("Only us"), null, "live is always public");
  await tap("Next");
  assert.equal(view.queryByLabelText(/^Place/), null, "a live one never asks for a place");
  await pickTomorrow("20:00");
  await certify();
  await tap("Send challenge");
  await view.findByRole("dialog", { name: "You vs Bo" });
  assert.equal(path(), "/arena/challenges/new");
  assert.deepEqual(sent[0]?.body, {
    username: "bo",
    over16: true,
    ruleSet: "RUN_V1",
    amount: 5000,
    title: null,
    winRule: null,
    rules: [],
    decidedBy: "CROWD",
    visibility: "PUBLIC",
    startsAt: tomorrowAt(20),
    place: null,
  });
  rtl.cleanup();
});

test("a refused challenge is fixed in place, and nothing is sent without a tap", async () => {
  let joined = false;
  const { view, rtl, sent, tap, pick, pickTomorrow, certify } = await open(
    "/arena/catalogue/run",
    null,
    ({ url }) => {
      if (url.endsWith("/enrollment")) {
        joined = true;
        return { enrolled: true, nickname: "Ann", sports: ["BOXING", "RUNNING"], updatedAt: null };
      }
      return joined
        ? challenge({ status: "PENDING" })
        : Response.json(
            { error: { code: "ARENA_SPORT_MISSING", message: "Join Arena first." } },
            { status: 409 },
          );
    },
  );
  await tap("CHALLENGE SOMEONE");
  await tap("Pick Bo");
  await view.findByLabelText("What's the challenge?");
  await tap("Next");
  await pick("You two");
  await tap("Next");
  await pickTomorrow("20:00");
  await certify();
  await tap("Send challenge");
  await tap("Join Arena");
  await view.findByText(/You are in Arena now/);
  assert.deepEqual(sent.at(-1)?.body, {
    privateConsent: true,
    over16: true,
    nickname: "Ann",
    sports: ["BOXING", "RUNNING"],
  });
  const before = sent.length;
  await tap("Send challenge");
  await view.findByRole("dialog", { name: "You vs Bo" });
  assert.equal(sent.length, before + 1);
  assert.equal((sent.at(-1)?.body as { username: string }).username, "bo", "nothing typed is lost");
  rtl.cleanup();
});

test("an own challenge is named, says how it is won, and is written the way it is won", async () => {
  const { view, rtl, sent, tap, pick, type, pickTomorrow, certify } = await open(
    "/arena/catalogue/own",
    null,
    () => challenge({ status: "PENDING" }),
  );
  await tap("CHALLENGE SOMEONE");
  await tap("Pick Bo");
  await type("Name your challenge", "Plank");
  await pick("Longest time");
  await tap("Next");
  await pick("You two");
  await tap("Next");
  view.getByText(/Plank/);
  await pickTomorrow("20:00");
  await certify();
  await tap("Send challenge");
  await view.findByRole("dialog", { name: "You vs Bo" });
  const { ruleSet, title, amount } = sent[0]?.body as Record<string, unknown>;
  assert.deepEqual([ruleSet, title, amount], ["OWN_LONGEST_V1", "Plank", null]);
  rtl.cleanup();

  const plank = await open(
    "/arena/challenges/c1",
    challenge({ ruleSet: "OWN_LONGEST_V1", title: "Plank", amount: null, sport: "OTHER" }),
  );
  await plank.tap("ADD SCORE");
  await plank.view.findByLabelText("You, minutes");
  plank.rtl.cleanup();
  const ball = await open(
    "/arena/challenges/c1",
    challenge({ ruleSet: "FOOTBALL_MATCH_V1", amount: null, sport: "FOOTBALL" }),
  );
  await ball.tap("ADD SCORE");
  await ball.view.findByText("You (goals)");
  ball.rtl.cleanup();
});

test("one athlete writes both scores, and the other is asked whether they are right", async () => {
  const mine = await open("/arena/challenges/c1", challenge({}), () => reported("CHALLENGER"));
  await mine.tap("ADD SCORE");
  assert.equal(mine.view.queryByLabelText(/photo/i), null, "no photo proof");
  await mine.type("You, minutes", "25");
  await mine.type("You, seconds", "0");
  await mine.type("Bo, minutes", "26");
  await mine.type("Bo, seconds", "40");
  await mine.tap("Send score");
  await mine.view.findByText(/Bo has 24 hours to confirm\. With no answer/);
  assert.deepEqual(mine.sent[0], {
    url: "/api/v1/arena/challenges/c1/results",
    body: { challengerScore: 1500, challengedScore: 1600 },
  });
  mine.rtl.cleanup();

  const theirs = await open("/arena/challenges/c1", reported("CHALLENGED"), () =>
    challenge({ status: "DISPUTED" }),
  );
  await theirs.view.findByRole("heading", { name: "Bo says this is the score. Right?" });
  await theirs.tap("No, it's wrong");
  await theirs.view.findByRole("heading", { name: "You don't agree. Settle it live." });
  assert.deepEqual(theirs.sent[0]?.body, { revision: 2, correct: false });
  theirs.rtl.cleanup();
});

test("a disagreement gets a live time, and the other athlete agrees to exactly that time", async () => {
  const startsAt = tomorrowAt(21);
  const proposed = (proposedByRole: "CHALLENGER" | "CHALLENGED") =>
    challenge({ status: "DISPUTED", settle: { startsAt, proposedByRole } });
  const mine = await open("/arena/challenges/c1", challenge({ status: "DISPUTED" }), () =>
    proposed("CHALLENGER"),
  );
  await mine.tap("PICK A TIME");
  await mine.pickTomorrow("21:00");
  await mine.tap("Send to Bo");
  await mine.view.findByText(/Bo has to agree to the time/);
  assert.deepEqual(mine.sent[0]?.body, { startsAt });
  mine.rtl.cleanup();

  const theirs = await open("/arena/challenges/c1", proposed("CHALLENGED"), () =>
    challenge({ decidedBy: "CROWD", startsAt }),
  );
  await theirs.tap("AGREE");
  await theirs.view.findByText("It's on. Go live when it starts.");
  assert.deepEqual(theirs.sent[0]?.body, { startsAt });
  theirs.rtl.cleanup();
});

test("an invitation can be kept between the two, or get another time", async () => {
  const keep = await open("/arena/challenges/c1", challenge(invited), () => challenge({}));
  await keep.view.findByRole("dialog", { name: "Ana called you out" });
  await keep.tap("Accept, but only us two see it");
  await keep.view.findByRole("button", { name: "ADD SCORE" });
  assert.deepEqual(keep.sent[0], {
    url: "/api/v1/arena/challenges/c1/accept",
    body: { visibility: "PRIVATE" },
  });
  keep.rtl.cleanup();

  const place = "The lake";
  const move = await open("/arena/challenges/c1", challenge({ ...invited, place }), () =>
    challenge({ id: "c2", status: "PENDING", place }),
  );
  await move.tap("Other time");
  assert.equal((await move.view.findByLabelText<HTMLInputElement>(/^Place/)).value, place);
  await move.pickTomorrow("21:00");
  await move.tap("Send suggestion");
  await move.rtl.waitFor(() => assert.equal(move.path(), "/arena/challenges/c2"));
  assert.deepEqual(move.sent[0], {
    url: "/api/v1/arena/challenges/c1/counter",
    body: { startsAt: tomorrowAt(21), place },
  });
  move.rtl.cleanup();
});

test("an athlete adds their live link, goes live, and says when they finished", async () => {
  const soon = new Date(Date.now() + 60_000).toISOString();
  const live = { decidedBy: "CROWD" as const, startsAt: soon };
  let stream: ArenaChallenge["viewerStream"] = null;
  const sent: string[] = [];
  const { view, rtl } = await openArena(me, "/arena/challenges/c1", (url, init) => {
    if (init?.method) {
      sent.push(`${init.method} ${url} ${String(init.body ?? "")}`.trim());
      if (url.endsWith("/live")) stream = "LIVE";
      if (url.endsWith("/finished")) stream = "FINISHED";
      return {};
    }
    if (url.endsWith("/arena/open")) return { posted: [], takenIds: [] };
    const now = challenge({ ...live, viewerStream: stream });
    return url.endsWith("/challenges") ? { items: [now], nextCursor: null } : now;
  });
  rtl.fireEvent.click(await view.findByRole("button", { name: "GO LIVE" }));
  rtl.fireEvent.change(await view.findByLabelText("Your live link"), {
    target: { value: "https://youtu.be/dQw4w9WgXcQ" },
  });
  rtl.fireEvent.click(view.getByRole("button", { name: "I'm live" }));
  const sheet = await view.findByRole("dialog", { name: "You are live" });
  rtl.fireEvent.click(rtl.within(sheet).getByRole("button", { name: "I'M FINISHED" }));
  await view.findByText(/Voting closes 10 minutes after you both finish/);
  assert.deepEqual(sent, [
    'PUT /api/v1/arena/challenges/c1/stream {"link":"https://youtu.be/dQw4w9WgXcQ"}',
    "POST /api/v1/arena/challenges/c1/stream/live",
    "POST /api/v1/arena/challenges/c1/stream/finished",
  ]);
  rtl.cleanup();
});

test("a result says who won and why, how the two stand, and offers a rematch", async () => {
  const won = challenge({
    status: "COMPLETED",
    decidedBy: "CROWD",
    resolution: "CROWD_VOTE",
    winner: "CHALLENGED",
    viewerRole: "CHALLENGED",
    challenger: athlete("bo", "Bo"),
    challenged: athlete("ana", "Ana"),
    tally: { challenger: 1, challenged: 3 },
  });
  const { view, rtl } = await openArena(me, "/arena/challenges/c1", (url) => {
    if (url.endsWith("/arena/open")) return { posted: [], takenIds: [] };
    if (url.endsWith("/rivalry")) return { meetings: 4, wins: 2, draws: 1, losses: 1 };
    return url.endsWith("/challenges") ? { items: [won], nextCursor: null } : won;
  });
  await view.findByRole("img", { name: "Ana against Bo, You won · Run" });
  view.getByRole("img", { name: "Ana 75%, Bo 25%" });
  view.getByText("Golazo!");
  view.getByText("The crowd decided. This is final.");
  const rivalry = await view.findByRole("region", { name: "Between you two" });
  assert.match(rivalry.textContent ?? "", /2–1.*Between you two, and 1 tie/);
  rtl.fireEvent.click(view.getByRole("button", { name: "REMATCH" }));
  await view.findByRole("heading", { name: "Challenge Bo" });
  assert.equal(view.getByLabelText<HTMLInputElement>("5 km").checked, true);
  rtl.cleanup();
});

test("athletes add their own way to win and their own rules, one line at a time", async () => {
  const { view, rtl, sent, tap, pick, type, pickTomorrow, certify } = await open(
    "/arena/catalogue/own",
    null,
    () => challenge({ status: "PENDING" }),
  );
  await tap("CHALLENGE SOMEONE");
  await tap("Pick Bo");
  await type("Name your challenge", "Arm wrestling");
  await tap("Add how you win");
  await type("Your way to win", "First to pin twice");
  await tap("Add a rule or note");
  await type("Rule 1", "Elbows stay down");
  await tap("Add a rule or note");
  await type("Rule 2", "No straps");
  await tap("Add a rule or note");
  await tap("Remove rule 3");
  await tap("Next");
  await pick("You two");
  await tap("Next");
  await pickTomorrow("20:00");
  await certify();
  await tap("Send challenge");
  await view.findByRole("dialog", { name: "You vs Bo" });
  const { ruleSet, winRule, rules } = sent[0]?.body as Record<string, unknown>;
  assert.deepEqual(
    [ruleSet, winRule, rules],
    ["OWN_BEST_V1", "First to pin twice", ["Elbows stay down", "No straps"]],
  );
  rtl.cleanup();
});

test("the invited athlete reads how it is won and the added rules before answering", async () => {
  const { view, rtl } = await open(
    "/arena/challenges/c1",
    challenge({
      ...invited,
      sport: "FOOTBALL",
      ruleSet: "FOOTBALL_MATCH_V1",
      amount: null,
      rules: ["Five a side"],
    }),
  );
  await view.findByText("The most goals at full time wins.");
  view.getByText("Five a side");
  rtl.cleanup();
});

test("an agreed challenge's time moves only when the other athlete agrees", async () => {
  const startsAt = tomorrowAt(18);
  const later = tomorrowAt(21);
  const agreed = (change: Partial<ArenaChallenge> = {}) => challenge({ startsAt, ...change });

  const mine = await open("/arena/challenges/c1", agreed());
  await mine.tap("Change the time");
  await mine.pickTomorrow("21:00");
  await mine.tap("Send to Bo");
  await mine.rtl.waitFor(() =>
    assert.deepEqual(mine.sent[0], {
      url: "/api/v1/arena/challenges/c1/time",
      body: { startsAt: later },
    }),
  );
  mine.rtl.cleanup();

  const theirs = await open(
    "/arena/challenges/c1",
    agreed({ settle: { startsAt: later, proposedByRole: "CHALLENGED" } }),
  );
  await theirs.view.findByText(/Bo proposes a new time/);
  await theirs.tap("AGREE");
  await theirs.rtl.waitFor(() =>
    assert.deepEqual(theirs.sent[0], {
      url: "/api/v1/arena/challenges/c1/time/accept",
      body: { startsAt: later },
    }),
  );
  theirs.rtl.cleanup();
});

test("a form opened from a challenge takes the sheet's place, and Back brings it back", async () => {
  const { view, rtl, tap } = await open("/arena/challenges/c1", challenge({ status: "ACCEPTED" }));
  await tap("ADD SCORE");
  await view.findByRole("button", { name: "Send score" });
  // A sheet left open is drawn above everything, the form included.
  assert.ok(view.queryByRole("dialog", { name: "You vs Bo" }) === null, "the sheet is away");
  await tap("Back");
  await view.findByRole("dialog", { name: "You vs Bo" });
  rtl.cleanup();
});

test("nothing goes out, and nobody joins, without the 16+ box", async () => {
  const { view, rtl, sent, tap, pick, pickTomorrow, certify } = await open(
    "/arena/catalogue/run",
    null,
    () => challenge({ status: "PENDING" }),
  );
  await tap("CHALLENGE SOMEONE");
  await tap("Pick Bo");
  await view.findByLabelText("What's the challenge?");
  await tap("Next");
  await pick("You two");
  await tap("Next");
  await pickTomorrow("20:00");
  await tap("Send challenge");
  assert.equal(sent.length, 0, "not ticked, not sent");
  await certify();
  await tap("Send challenge");
  await rtl.waitFor(() => assert.equal((sent[0]?.body as { over16: boolean }).over16, true));
  rtl.cleanup();
});

test("an agreed challenge offers no score until it starts", async () => {
  const { view, rtl } = await open(
    "/arena/challenges/c1",
    challenge({ status: "ACCEPTED", startsAt: tomorrowAt(18) }),
  );
  await view.findByText(/Add the score from the start time/);
  assert.ok(view.queryByRole("button", { name: "ADD SCORE" }) === null);
  rtl.cleanup();
});

test("Esports asks What game? in place of What's the challenge?", async () => {
  const { view, rtl, sent, tap, pick, type, pickTomorrow, certify } = await open(
    "/arena/catalogue/run",
    null,
    () => challenge({ status: "PENDING" }),
  );
  await tap("CHALLENGE SOMEONE");
  await tap("Pick Bo");
  await type("What's the challenge?", "ESPORTS_MATCH_V1");
  assert.equal(view.queryByLabelText("What's the challenge?"), null);
  await type("What game?", "Rocket League");
  await tap("Not a video game?");
  await type("What's the challenge?", "ESPORTS_MATCH_V1");
  assert.equal((await view.findByLabelText<HTMLInputElement>("What game?")).value, "Rocket League");
  await tap("Next");
  await pick("You two");
  await tap("Next");
  await pickTomorrow("20:00");
  await certify();
  await tap("Send challenge");
  await view.findByRole("dialog", { name: "You vs Bo" });
  const { ruleSet, title, amount, winRule } = sent[0]?.body as Record<string, unknown>;
  assert.deepEqual(
    [ruleSet, title, amount, winRule],
    ["ESPORTS_MATCH_V1", "Rocket League", null, null],
  );
  rtl.cleanup();
});
