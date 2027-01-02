import assert from "node:assert/strict";
import test from "node:test";
import { openArena } from "./helpers/arena-page";

const athlete = (username: string, displayName: string) => ({
  username,
  displayName,
  photoUrl: null,
  nickname: null,
});
const liveAt = "2027-01-01T12:00:00.000Z";
const challenger = { role: "CHALLENGER", provider: "YOUTUBE", ref: "dQw4w9WgXcQ", liveAt };
const challenged = { role: "CHALLENGED", provider: "TWITCH", ref: "some_channel", liveAt };
const live = (streams: unknown[], change: object = {}) => ({
  id: "c1",
  ruleSet: "PUSH_UPS_60_SECONDS_V1",
  amount: null,
  challenger: athlete("ana", "Ana"),
  challenged: athlete("bo", "Bo"),
  startsAt: null,
  streams,
  hiddenStreams: [],
  vote: null,
  resolution: null,
  winner: null,
  ...change,
});
const voting = { total: 3, closesAt: "2099-01-01T12:00:00.000Z", open: true, tally: null };
const member = (username: string) =>
  ({ id: username, presentation: { username, displayName: username, photoUrl: null } }) as never;
const fan = member("fan");

/** One live challenge, and an empty list of the others. */
const answering = (one: () => unknown, own: (url: string, init?: RequestInit) => unknown) => {
  return (url: string, init?: RequestInit) => {
    if (url.endsWith("/public/v1/arena/live")) return { items: [] };
    if (url.includes("/public/v1/arena/open")) return { items: [], nextCursor: null };
    if (url.endsWith("/public/v1/arena/solo")) return { items: [] };
    if (url.endsWith("/arena/solo")) return { live: null };
    if (url.endsWith("/arena/open")) return { posted: [], takenIds: [] };
    if (url.includes("/public/")) return one();
    if (url.endsWith("/arena/challenges")) return { items: [], nextCursor: null };
    return own(url, init);
  };
};

test("a signed-out visitor watches both athletes, each player loading only on tap", async () => {
  const asked: string[] = [];
  const { view, rtl } = await openArena(
    null,
    "/arena/live/c1",
    answering(
      () => live([challenger, challenged], { vote: voting }),
      (url) => asked.push(url),
    ),
  );
  // The first route loads nested lazy Arena modules; await the real control under CI load.
  const watch = await view.findByRole("button", { name: "Watch Ana" }, { timeout: 5000 });
  assert.equal(document.querySelector("iframe"), null, "nothing loads by itself");
  rtl.fireEvent.click(watch);
  rtl.fireEvent.click(view.getByRole("button", { name: "Watch Bo" }));
  const sources = [...document.querySelectorAll("iframe")].map((frame) => frame.src);
  assert.match(sources[0]!, /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
  assert.match(
    sources[1]!,
    /^https:\/\/player\.twitch\.tv\/\?channel=some_channel&parent=localhost/,
  );
  const support = view.getByRole("link", { name: /Support Ana/ });
  assert.equal(
    decodeURIComponent(support.getAttribute("href") ?? ""),
    "/signin?returnTo=/arena/live/c1",
  );
  assert.equal(view.queryByRole("button", { name: "Report" }), null);
  assert.deepEqual(asked, [], "nothing private is asked for");
  rtl.cleanup();
});

test("one shared camera gives one player, and no stream gives the poster", async () => {
  const none = () => ({});
  const shared = await openArena(
    null,
    "/arena/live/c1",
    answering(() => live([challenger, { ...challenger, role: "CHALLENGED" }]), none),
  );
  await shared.view.findByRole("button", { name: "Watch Ana and Bo" });
  assert.equal(shared.view.queryByRole("button", { name: "Watch Bo" }), null);
  shared.rtl.cleanup();

  const nobody = await openArena(
    null,
    "/arena/live/c1",
    answering(() => live([]), none),
  );
  await nobody.view.findByRole("img", { name: "Ana against Bo, Nobody is live yet" });
  nobody.view.getByText("Voting opens when they are both live.");
  nobody.rtl.cleanup();

  const hidden = await openArena(
    null,
    "/arena/live/c1",
    answering(() => live([challenger], { hiddenStreams: ["CHALLENGED"] }), none),
  );
  await hidden.view.findByText("Bo's video is hidden after reports. The vote goes on.");
  hidden.rtl.cleanup();
});

test("a member supports one athlete and can switch, and sees only how many voted", async () => {
  let choice: string | null = null;
  const sent: string[] = [];
  const { view, rtl } = await openArena(
    fan,
    "/arena/live/c1",
    answering(
      () => live([challenger, challenged], { vote: { ...voting, total: choice ? 4 : 3 } }),
      (_url, init) => {
        if (init?.method === "PUT") {
          choice = (JSON.parse(String(init.body)) as { choice: string }).choice;
          sent.push(choice);
        }
        return { choice, refusal: null };
      },
    ),
  );
  await view.findByText("Votes hidden · 3 voted");
  await rtl.waitFor(() =>
    assert.match(view.container.textContent ?? "", /You can change your vote until it closes/),
  );
  rtl.fireEvent.click(view.getByRole("button", { name: /Support Ana/ }));
  await view.findByRole("button", { name: /Support Ana.*Your vote/, pressed: true });
  await view.findByText("Votes hidden · 4 voted");
  rtl.fireEvent.click(view.getByRole("button", { name: /Support Bo/ }));
  await view.findByRole("button", { name: /Support Bo.*Your vote/, pressed: true });
  assert.deepEqual(sent, ["CHALLENGER", "CHALLENGED"]);
  assert.doesNotMatch(view.container.textContent ?? "", /%/, "no split before it closes");

  // Cheering is not a vote, and always says its words.
  rtl.fireEvent.click(view.getByRole("button", { name: "Respect" }));
  assert.equal(view.getAllByText("Respect").length, 2);
  assert.equal(sent.length, 2);
  rtl.cleanup();
});

test("who may not vote is told why, and an athlete has no vote of their own", async () => {
  const refused = await openArena(
    fan,
    "/arena/live/c1",
    answering(
      () => live([challenger, challenged], { vote: voting }),
      () => ({ choice: null, refusal: "Your account is newer than this challenge." }),
    ),
  );
  await refused.view.findByText("Your account is newer than this challenge.");
  assert.equal(refused.view.queryByRole("button", { name: /Support/ }), null);
  refused.rtl.cleanup();

  const own = await openArena(
    member("ana"),
    "/arena/live/c1",
    answering(
      () => live([challenger, challenged], { vote: voting }),
      () => {
        throw new Error("an athlete's vote is never asked for");
      },
    ),
  );
  const back = await own.view.findByRole("link", { name: "Open your challenge" });
  assert.equal(back.getAttribute("href"), "/arena/challenges/c1");
  assert.equal(own.view.queryByRole("button", { name: /Support|Report/ }), null);
  own.rtl.cleanup();
});

test("a member reports a video once, after being asked", async () => {
  const sent: string[] = [];
  const { view, rtl } = await openArena(
    fan,
    "/arena/live/c1",
    answering(
      () => live([challenger]),
      (url, init) => {
        sent.push(`${init?.method} ${url} ${String(init?.body)}`);
        return { reported: true };
      },
    ),
  );
  rtl.fireEvent.click(await view.findByRole("button", { name: "Report" }));
  assert.equal(sent.length, 0);
  rtl.fireEvent.click(view.getByRole("button", { name: "REPORT" }));
  const done = await view.findByRole<HTMLButtonElement>("button", { name: "Reported" });
  assert.equal(done.disabled, true);
  assert.equal(sent.length, 1);
  assert.match(sent[0]!, /CHALLENGER/);
  rtl.cleanup();
});

test("whoever is watching when it is decided sees the reveal, and later visitors the result", async () => {
  const decided = live([], {
    vote: { total: 4, closesAt: liveAt, open: false, tally: { challenger: 1, challenged: 3 } },
    resolution: "CROWD_VOTE",
    winner: "CHALLENGED",
  });
  let now: unknown = live([challenger, challenged], { vote: { ...voting, open: false } });
  const watching = await openArena(
    fan,
    "/arena/live/c1",
    answering(
      () => now,
      () => ({}),
    ),
  );
  await watching.view.findByText("Voting is closed · 3 voted");
  now = decided;
  // They come back from YouTube or Twitch to this page.
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  watching.rtl.fireEvent(document, new window.Event("visibilitychange"));
  const reveal = await watching.view.findByRole("dialog", { name: "The crowd has decided" });
  watching.rtl.within(reveal).getByRole("img", { name: "Ana against Bo, And the winner is" });
  await watching.view.findByRole("dialog", { name: "Bo won" }, { timeout: 5000 });
  watching.view.getByText("Bo won. The crowd decided with 4 votes.");
  watching.rtl.cleanup();

  const later = await openArena(
    fan,
    "/arena/live/c1",
    answering(
      () => decided,
      () => ({}),
    ),
  );
  await later.view.findByRole("img", { name: "Ana 25%, Bo 75%" });
  assert.ok(later.view.queryByRole("dialog") === null);
  later.view.getByRole("button", { name: "DUEL BO" });
  later.rtl.cleanup();
});

test("Live shows the first one running and lists the others", async () => {
  const { view, rtl } = await openArena(null, "/arena/live", (url) => {
    const { challenger: ana, challenged: bo, ruleSet, amount } = live([]);
    const one = { ruleSet, amount, challenger: ana, challenged: bo, voting: true };
    if (url.endsWith("/public/v1/arena/live"))
      return {
        items: [
          { ...one, id: "c1" },
          { ...one, id: "c2" },
        ],
      };
    return live([challenger]);
  });
  await view.findByRole("button", { name: "Watch Ana" });
  const other = view.getByRole("link", { name: "Watch Ana vs Bo" });
  assert.equal(other.getAttribute("href"), "/arena/live/c2");
  rtl.cleanup();
});
