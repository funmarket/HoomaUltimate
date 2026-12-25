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

test("an athlete proposes a run on one screen, then sends how it ended", async () => {
  const posts: { url: string; body: unknown }[] = [];
  const saved = {
    id: "c1",
    sport: "RUNNING",
    ruleSet: "RUN_V1",
    amount: 5000,
    startsAt: null,
    place: "The lake",
    challenger: athlete("ana", "Ana"),
    challenged: athlete("bo", "Bo"),
    viewerRole: "CHALLENGER",
    status: "ACCEPTED",
    expiresAt: "2030-01-01T00:00:00.000Z",
    respondedAt: null,
    cancelledAt: null,
    createdAt: "2030-01-01T00:00:00.000Z",
    resultProposals: [],
  } as unknown as ArenaChallenge;
  const { view, rtl, path, state } = await openArena(me, "/arena/catalogue/run", (url, init) => {
    if (init?.method === "POST")
      posts.push({
        url,
        // A result report sends its scores as headers and its photo as the body.
        body:
          typeof init.body === "string"
            ? JSON.parse(init.body)
            : ["challenger", "challenged"].map((side) =>
                Number(new Headers(init.headers).get(`x-hooma-${side}-score`)),
              ),
      });
    if (url.includes("/public/")) return { items: [], nextCursor: null };
    return url.endsWith("/challenges") && init?.method !== "POST"
      ? { items: [saved], nextCursor: null }
      : saved;
  });
  const tap = async (name: string | RegExp) =>
    rtl.fireEvent.click(await view.findByRole("button", { name }));
  const type = async (label: string | RegExp, value: string) =>
    rtl.fireEvent.change(await view.findByLabelText(label), { target: { value } });

  await tap("Challenge by username");
  assert.equal(view.queryByRole("button", { name: "Next" }), null, "one screen, no steps");
  await tap("Bo");
  assert.equal((view.getByLabelText("Who do you challenge?") as HTMLInputElement).value, "bo");
  rtl.fireEvent.click(await view.findByLabelText("5 km"));
  rtl.fireEvent.click(await view.findByLabelText("Pick now"));
  await tap(/^Tomorrow/);
  await tap("20:00");
  await type(/^Place/, "The lake");
  await tap("Send challenge");
  await rtl.waitFor(() => assert.equal(path(), "/arena/challenges/c1"));
  assert.match(JSON.stringify(state()), /Challenge sent to @bo\./);
  const eight = new Date();
  eight.setDate(eight.getDate() + 1);
  eight.setHours(20, 0, 0, 0);
  assert.deepEqual(posts[0]?.body, {
    username: "bo",
    ruleSet: "RUN_V1",
    amount: 5000,
    visibility: "PRIVATE",
    startsAt: eight.toISOString(),
    place: "The lake",
  });

  await tap("Enter the result");
  await type("Ana, minutes", "25");
  await type("Ana, seconds", "0");
  await type("Bo, minutes", "26");
  await type("Bo, seconds", "40");
  rtl.fireEvent.change(await view.findByLabelText("Photo that shows the result"), {
    target: { files: [new window.File(["x"], "finish.jpg", { type: "image/jpeg" })] },
  });
  await tap("Send result");
  await view.findByText("Result sent.");
  assert.deepEqual(posts[1]?.body, [1500, 1600]);
  rtl.cleanup();
});

test("a refused challenge is fixed in place, and an invitation can get another time", async () => {
  const calls: { url: string; body: unknown }[] = [];
  const waiting = {
    id: "w1",
    sport: "RUNNING",
    ruleSet: "RUN_V1",
    amount: 5000,
    startsAt: "2030-01-05T18:00:00.000Z",
    place: "The lake",
    challenger: athlete("bo", "Bo"),
    challenged: athlete("ana", "Ana"),
    viewerRole: "CHALLENGED",
    status: "PENDING",
    expiresAt: "2030-01-01T00:00:00.000Z",
    respondedAt: null,
    cancelledAt: null,
    createdAt: "2030-01-01T00:00:00.000Z",
    resultProposals: [],
  } as unknown as ArenaChallenge;
  let sports = ["GYM_FITNESS"];
  const { view, rtl, path, state } = await openArena(me, "/arena/catalogue/run", (url, init) => {
    const answer = (body: unknown, status = 200) => Response.json(body, { status });
    if (init?.method) calls.push({ url, body: JSON.parse(String(init.body)) });
    if (url.includes("/public/")) return answer({ items: [], nextCursor: null });
    if (url.endsWith("/enrollment")) {
      if (init?.method === "PUT")
        sports = (JSON.parse(String(init.body)) as typeof enrolled).sports;
      const enrolled = { enrolled: true, nickname: "Ann", sports, updatedAt: null };
      return answer(enrolled);
    }
    if (url.endsWith("/counter")) return answer({ ...waiting, id: "w2" }, 201);
    if (init?.method !== "POST") return answer({ items: [waiting], nextCursor: null });
    return sports.includes("RUNNING")
      ? answer(
          { error: { code: "ARENA_OPPONENT_UNAVAILABLE", message: "Challenge not sent." } },
          404,
        )
      : answer({ error: { code: "ARENA_SPORT_MISSING", message: "Not in your sports yet." } }, 409);
  });
  const tap = async (name: string | RegExp) =>
    rtl.fireEvent.click(await view.findByRole("button", { name }));

  await tap("Challenge by username");
  rtl.fireEvent.change(await view.findByLabelText("Who do you challenge?"), {
    target: { value: "@Bo" },
  });
  await tap("Send challenge");
  const add = await view.findByRole("button", { name: "Add Running to my sports" });
  rtl.fireEvent.click(add);
  const send = view.getByRole("button", { name: "Send challenge" }) as HTMLButtonElement;
  assert.equal(send.disabled, true, "a challenge waits until the sport is saved");
  await view.findByText(/Running is in your sports now/);
  assert.deepEqual(calls.at(-1)?.body, {
    privateConsent: true,
    nickname: "Ann",
    sports: ["GYM_FITNESS", "RUNNING"],
  });
  const typed = view.getByLabelText("Who do you challenge?") as HTMLInputElement;
  assert.equal(typed.value, "@Bo", "nothing typed is lost");
  const before = calls.length;
  await tap("Send challenge");
  await tap("Open the waiting challenge");
  await rtl.waitFor(() => assert.equal(path(), "/arena/challenges/w1"));
  assert.match(JSON.stringify(state()), /This challenge is still waiting\./);
  assert.equal(calls.length, before + 1, "nothing is sent without a tap");

  await tap("Suggest another time");
  assert.equal((await view.findByLabelText<HTMLInputElement>(/^Place/)).value, "The lake");
  await tap(/^Tomorrow/);
  await tap("21:00");
  await tap("Send suggestion");
  await view.findByText("Suggestion sent to @ana.");
  const nine = new Date();
  nine.setDate(nine.getDate() + 1);
  nine.setHours(21, 0, 0, 0);
  assert.deepEqual(calls.at(-1), {
    url: "/api/v1/arena/challenges/w1/counter",
    body: { startsAt: nine.toISOString(), place: "The lake" },
  });
  rtl.cleanup();
});
