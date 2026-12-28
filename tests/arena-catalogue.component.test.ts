import assert from "node:assert/strict";
import test from "node:test";
import { openArena } from "./helpers/arena-page";

const person = (username: string) => ({
  username,
  displayName: username.toUpperCase(),
  photoUrl: null,
  nickname: null,
});
const card = (id: string, one: string, other: string, seconds?: readonly [number, number]) => ({
  id,
  ruleSet: "RUN_V1",
  amount: 5000,
  decidedBy: "ATHLETES",
  startsAt: null,
  state: seconds ? "COMPLETED" : "ACCEPTED",
  challenger: person(one),
  challenged: person(other),
  resolution: seconds ? "MATCHED_REPORTS" : null,
  winner: seconds ? "CHALLENGER" : null,
  tally: null,
  result: seconds ? { challengerScore: seconds[0], challengedScore: seconds[1] } : null,
});
const own = {
  id: "own",
  sport: "RUNNING",
  ruleSet: "RUN_V1",
  amount: 5000,
  decidedBy: "ATHLETES",
  settle: null,
  viewerStream: null,
  resolution: null,
  winner: null,
  tally: null,
  startsAt: null,
  place: null,
  status: "ACCEPTED",
  visibility: "PUBLIC",
  viewerRole: "CHALLENGER",
  challenger: { ...person("ana"), enrolled: true },
  challenged: { ...person("bo"), enrolled: true },
  resultProposals: [],
  createdAt: "2030-01-01T00:00:00.000Z",
  expiresAt: "2030-01-08T00:00:00.000Z",
  respondedAt: "2030-01-02T00:00:00.000Z",
  cancelledAt: null,
};
const me = {
  id: "u1",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
} as never;

async function open(
  viewer: typeof me | null,
  address: string,
  respond: (url: string) => unknown = () => undefined,
) {
  const asked: string[] = [];
  const page = await openArena(viewer, address, (url) => {
    asked.push(url);
    const special = respond(url);
    if (special !== undefined) return special;
    if (url.includes("/public/v1/arena/open")) return { items: [], nextCursor: null };
    if (url.endsWith("/arena/open")) return { posted: [], takenIds: [] };
    if (url.includes("/public/v1/arena/challenges"))
      return {
        items: [card("mine", "ana", "bo"), card("theirs", "cy", "dee", [1200, 1300])],
        nextCursor: null,
      };
    if (url.includes("/arena/athletes"))
      return { items: [{ ...person("bo"), sports: ["BOXING", "RUNNING"] }], nextCursor: null };
    if (url.endsWith("/arena/challenges")) return { items: [own], nextCursor: null };
    return { items: [], nextCursor: null };
  });
  return { ...page, asked };
}

const answer = (items: unknown[]) => ({ items, nextCursor: null });

test("the fight card is one menu: open, tonight's events, coming up", async () => {
  const { view, rtl, asked } = await open(null, "/arena/challenges", (url) => {
    if (url.endsWith("/public/v1/arena/live"))
      return { items: [{ ...card("on", "eve", "flo"), voting: true }] };
    return url.includes("state=ACCEPTED") ? answer([card("mine", "ana", "bo")]) : undefined;
  });
  const menu = await view.findByRole("group", { name: "Challenges" });
  const part = (name: string) => rtl.within(menu).getByRole("button", { name });
  assert.deepEqual(
    rtl
      .within(menu)
      .getAllByRole("button")
      .map((one) => one.textContent),
    ["All", "Open", "Tonight's events", "Coming up"],
  );
  assert.equal(part("All").getAttribute("aria-pressed"), "true");
  await view.findByRole("region", { name: "Tonight's events" });
  view.getByRole("region", { name: "Open challenges" });
  view.getByRole("region", { name: "Coming up" });
  rtl.fireEvent.click(part("Tonight's events"));
  assert.ok(view.queryByRole("region", { name: "Coming up" }) === null, "one part at a time");
  const main = await view.findByRole("region", { name: "Tonight's events" });
  const watch = await rtl.within(main).findByRole("link", { name: "WATCH LIVE" });
  assert.equal(watch.getAttribute("href"), "/arena/live/on");
  rtl.fireEvent.click(part("Coming up"));
  const coming = view.getByRole("region", { name: "Coming up" });
  await rtl.within(coming).findByRole("img", { name: "ANA against BO, Run · 5 km" });
  assert.equal(
    asked.some((url) => url.includes("/api/v1/arena")),
    false,
    "nothing private is asked of a guest",
  );
  rtl.cleanup();
});

test("All says once that the card is empty", async () => {
  const { view, rtl } = await open(null, "/arena/challenges", (url) =>
    url.endsWith("/public/v1/arena/live") ? { items: [] } : answer([]),
  );
  await view.findByText("Nothing on the fight card yet.");
  assert.ok(view.queryByText(/Nobody/) === null, "no line for each empty part");
  rtl.cleanup();
});

test("Results name the winner and how it was decided, with a duel against them", async () => {
  const { view, rtl, asked } = await open(me, "/arena/challenges/results", (url) =>
    url.includes("state=COMPLETED") ? answer([card("over", "cy", "dee", [1200, 1300])]) : undefined,
  );
  await view.findByRole("img", { name: "CY against DEE, CY won · Run" });
  view.getByText("Both confirmed the score · 20:00 to 21:40");
  rtl.fireEvent.click(view.getByRole("button", { name: "DUEL CY" }));
  await view.findByRole("heading", { name: "Challenge CY" });
  assert.equal(asked.filter((url) => url.endsWith("/api/v1/arena/challenges")).length, 1);
  rtl.cleanup();
});

test("Mine counts what waits for you, and a failed public list leaves it working", async () => {
  const { view, rtl } = await open(me, "/arena/challenges", (url) => {
    if (url.includes("/public/")) throw new Error("offline");
    return undefined;
  });
  // The open challenges, tonight's events and what is coming each say so.
  await rtl.waitFor(() =>
    assert.equal(view.getAllByRole("button", { name: "Try again" }).length, 3),
  );
  for (const part of ["Open", "Tonight's events", "Coming up"]) {
    rtl.fireEvent.click(await view.findByRole("button", { name: part }));
    await view.findByRole("button", { name: "Try again" });
  }
  await view.findByLabelText("1 waiting for you");
  rtl.fireEvent.click(view.getByRole("link", { name: /^Mine/ }));
  const row = await view.findByRole("link", { name: "Add score: BO, Run · 5 km" });
  assert.equal(row.getAttribute("href"), "/arena/challenges/own");
  rtl.cleanup();

  const guest = await open(null, "/arena/challenges/mine");
  await guest.view.findByRole("link", { name: "SIGN IN TO SEE YOURS" });
  guest.rtl.cleanup();
});

test("a challenge has its own page, and Back returns to the catalogue", async () => {
  const { view, rtl, asked, path, back } = await open(me, "/arena/catalogue");
  const list = await view.findByRole("region", { name: "16 types" });
  assert.equal(rtl.within(list).getAllByRole("link").length, 16);
  assert.deepEqual(
    rtl
      .within(list)
      .getAllByRole("link")
      .slice(8, 11)
      .map((link) => link.querySelector("b")!.textContent),
    ["Dance battle", "Your own", "Football"],
    "the tiles stand in the approved order",
  );
  rtl.fireEvent.click(rtl.within(list).getByRole("link", { name: /Run 1, 3, 5/ }));
  assert.equal(path(), "/arena/catalogue/run");
  await view.findByRole("heading", { name: "Run" });
  view.getByText("Fastest time wins");
  view.getByText("1, 3, 5 or 10 km");
  await view.findByRole("img", { name: "CY against DEE, CY won · Run" });
  assert.ok(asked.some((url) => url.includes("/athletes?sport=RUNNING")));
  assert.ok(asked.some((url) => url.includes("/challenges?ruleSet=RUN_V1")));

  rtl.fireEvent.click(await view.findByRole("button", { name: "Duel BO" }));
  assert.equal(
    (await view.findByLabelText<HTMLSelectElement>("What's the challenge?")).value,
    "RUN_V1",
    "the challenge of this page is chosen already",
  );
  rtl.fireEvent.click(view.getByRole("button", { name: "Back" }));

  rtl.fireEvent.click(view.getByRole("button", { name: "CHALLENGE SOMEONE" }));
  const sheet = await view.findByRole("dialog", { name: "New challenge" });
  rtl.fireEvent.click(rtl.within(sheet).getByRole("button", { name: "Close" }));

  back();
  await view.findByRole("region", { name: "16 types" });
  assert.equal(path(), "/arena/catalogue");
  rtl.cleanup();
});

test("a guest's challenge from the catalogue comes back to that challenge", async () => {
  const { view, rtl } = await open(null, "/arena/catalogue/run");
  const link = await view.findByRole("link", { name: "Duel BO" });
  assert.equal(
    decodeURIComponent(link.getAttribute("href") ?? ""),
    "/signin?returnTo=/arena/catalogue/run?challenge=bo&type=run",
  );
  rtl.cleanup();
  const odd = await open(me, "/arena/catalogue/chess");
  await odd.view.findByText("Arena has no such challenge.");
  odd.rtl.cleanup();
});
