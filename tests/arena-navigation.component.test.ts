import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import type { PlayerCardWindow } from "../packages/frontend/src/arena/arena-context";
import { arenaPath } from "../packages/frontend/src/arena/arena-path";
import { CHALLENGE_TYPES } from "../packages/frontend/src/arena/challenges/arena-challenge-text";
import { openArena } from "./helpers/arena-page";

const me = {
  id: "u1",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
} as never;
const challenge = (id: string) => ({
  id,
  sport: "GYM_FITNESS",
  ruleSet: "PULL_UPS_V1",
  amount: null,
  decidedBy: "ATHLETES",
  settle: null,
  viewerStream: null,
  resolution: "MATCHED_REPORTS",
  winner: "CHALLENGER",
  tally: null,
  startsAt: null,
  place: null,
  status: "COMPLETED",
  visibility: "PRIVATE",
  viewerRole: "CHALLENGER",
  challenger: {
    username: "ana",
    displayName: "Ana",
    photoUrl: null,
    nickname: null,
    enrolled: true,
  },
  challenged: { username: "bo", displayName: "Bo", photoUrl: null, nickname: null, enrolled: true },
  resultProposals: [],
  createdAt: "2030-01-01T00:00:00.000Z",
  expiresAt: "2030-01-08T00:00:00.000Z",
  respondedAt: null,
  cancelledAt: null,
});
const respond = (url: string) => {
  if (url.endsWith("/arena/open")) return { posted: [], takenIds: [] };
  if (url.endsWith("/arena/enrollment"))
    return { enrolled: true, nickname: null, sports: ["BOXING"], shown: false, updatedAt: null };
  if (url.endsWith("/arena/challenges"))
    return { items: [challenge("c1"), challenge("c2")], nextCursor: null };
  const one = /\/challenges\/(c1|c2|old)$/.exec(url)?.[1];
  if (one) return challenge(one);
  if (url.endsWith("/rivalry")) return { meetings: 0, wins: 0, draws: 0, losses: 0 };
  if (url.includes("/challenges/gone"))
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  return { items: [], nextCursor: null };
};

test("each challenge has its own address, and no two share one", () => {
  const addresses = CHALLENGE_TYPES.map((type) => arenaPath.catalogue(type));
  assert.equal(new Set(addresses).size, CHALLENGE_TYPES.length);
  for (const address of addresses) assert.match(address, /^\/arena\/catalogue\/[a-z0-9-]+$/);
});

test("the four tabs and the parts of Challenges are pages of their own, and Back goes through them", async () => {
  const { view, rtl, path, back } = await openArena(me, "/arena", respond);
  const tabs = view.getByRole("navigation", { name: "Arena sections" });
  const current = () => tabs.querySelector('[aria-current="page"]')?.textContent;
  assert.equal(current(), "Leaderboard");
  await view.findByRole("heading", { name: "Matches" });
  assert.deepEqual(
    rtl
      .within(tabs)
      .getAllByRole("link")
      .map((link) => link.textContent),
    ["Leaderboard", "Challenges", "Gladiators", "Train"],
  );
  rtl.fireEvent.click(rtl.within(tabs).getByRole("link", { name: "Gladiators" }));
  await rtl.waitFor(() =>
    assert.deepEqual([path(), current()], ["/arena/gladiators", "Gladiators"]),
  );
  assert.equal(view.queryByRole("link", { name: "Athletes" }), null, "Arena is a primary page");
  for (const [name, address, tab, navigation] of [
    ["Challenges", "/arena/challenges", "Challenges"],
    ["Teams", "/arena/challenges/teams", "Challenges", "Challenges"],
    ["Individual", "/arena/challenges", "Challenges", "Challenges"],
    ["16 types", "/arena/catalogue", "Challenges"],
    ["Mine", "/arena/challenges/mine", "Challenges"],
    ["Results", "/arena/challenges/results", "Challenges"],
    ["Live", "/arena/live", "Challenges"],
    ["Individual", "/arena/challenges", "Challenges", "Challenges"],
    ["Leaderboard", "/arena/ranks", "Leaderboard"],
    ["Train", "/arena/training", "Train"],
  ] as const) {
    const links = navigation
      ? rtl.within(await view.findByRole("navigation", { name: navigation }))
      : name === "Challenges"
        ? rtl.within(tabs)
        : view;
    rtl.fireEvent.click(await links.findByRole("link", { name }));
    await rtl.waitFor(() => assert.deepEqual([path(), current()], [address, tab]));
  }
  await view.findByRole("button", { name: /^At home/ });
  back();
  await rtl.waitFor(() => assert.equal(current(), "Leaderboard"));
  rtl.cleanup();
});

test("an address that is nothing in Arena says so, and is never sent elsewhere", async () => {
  for (const [address, words] of [
    ["/arena/nothing", "Page not found"],
    ["/arena/athletes", "Page not found"],
    ["/arena/catalogue/chess", "Arena has no such challenge."],
  ] as const) {
    const { view, rtl, path } = await openArena(me, address, respond);
    await view.findByText(words);
    assert.equal(path(), address);
    rtl.cleanup();
  }
});

test("a notice opens its challenge, even one further back, and a missing one says so", async () => {
  const rows = (view: Awaited<ReturnType<typeof openArena>>["view"]) =>
    [...view.container.querySelectorAll("[data-challenge]")].map((one) =>
      one.getAttribute("data-challenge"),
    );
  const opened = await openArena(me, "/arena/challenges/c2", respond);
  const sheet = await opened.view.findByRole("dialog", { name: "Result" });
  opened.rtl.fireEvent.click(opened.rtl.within(sheet).getByRole("button", { name: "Close" }));
  assert.equal(opened.path(), "/arena/challenges/mine");
  assert.ok(opened.view.queryByRole("dialog") === null);
  opened.rtl.cleanup();

  const old = await openArena(me, "/arena/challenges/old", respond);
  await old.view.findByRole("dialog", { name: "Result" });
  assert.deepEqual(rows(old.view).sort(), ["c1", "c2", "old"]);
  old.rtl.cleanup();

  const gone = await openArena(me, "/arena/challenges/gone", respond);
  await gone.view.findByText("That challenge is not here any more, or it is not yours.");
  assert.equal(rows(gone.view).length, 2);
  gone.rtl.cleanup();
});

test("Arena leaves theme controls in Settings while retaining its banner slot", async () => {
  const { view, rtl } = await openArena(me, "/arena", respond);
  try {
    await view.findByRole("heading", { name: "Matches" });
    assert.equal(view.queryByRole("button", { name: "Theme" }), null);
    assert.ok(view.container.querySelector(".arena-top"));
  } finally {
    rtl.cleanup();
  }
});

test("Teams merges the two public fixture sources and links back to their owners", async () => {
  const home = { id: "home", name: "Home Team", badgeUrl: "/badge.webp" };
  const away = { id: "away", name: "Away Team", badgeUrl: null };
  const match = {
    home,
    away,
    format: "FIVE_V_FIVE",
    startsAt: "2030-01-01T12:00:00.000Z",
    stream: null,
  };
  const { view, rtl } = await openArena(null, "/arena/challenges/teams", (url) => {
    if (url.includes("/teams/challenge-feed"))
      return {
        items: [
          {
            ...match,
            id: "c1",
            kind: "challenge",
            gameId: "g1",
            tournament: null,
            status: "CONFIRMED",
            score: null,
          },
        ],
        nextCursor: null,
      };
    if (url.includes("/tournaments/fixture-feed"))
      return {
        items: [
          {
            ...match,
            id: "f1",
            kind: "tournament",
            gameId: null,
            tournament: { id: "t1", name: "HOOMA Cup", round: 2 },
            status: "COMPLETED",
            score: { home: 3, away: 1 },
          },
        ],
        nextCursor: null,
      };
    return respond(url);
  });
  try {
    const feed = rtl.within(await view.findByRole("region", { name: "Teams" }));
    const links = await feed.findAllByRole("link", { name: "Open match" });
    assert.deepEqual(
      links.map((link) => link.getAttribute("href")),
      ["/teams/games/g1", "/tournaments/t1/matches/f1"],
    );
    assert.ok(feed.getByText("HOOMA Cup · Round 2"));
    assert.ok(feed.getByText("3 : 1"));
    rtl.fireEvent.click(feed.getByRole("button", { name: "Results" }));
    assert.equal(feed.getAllByRole("link", { name: "Open match" }).length, 1);
  } finally {
    rtl.cleanup();
  }
});

test("Live keeps the individual feed and opens the original match for a team broadcast", async () => {
  const calls: string[] = [];
  const { view, rtl } = await openArena(null, "/arena/live", (url) => {
    calls.push(url);
    if (url.includes("/teams/challenge-feed?live=true"))
      return {
        items: [
          {
            id: "challenge",
            kind: "challenge",
            gameId: "game",
            tournament: null,
            home: { id: "a", name: "Alpha", badgeUrl: null },
            away: { id: "b", name: "Beta", badgeUrl: null },
            startsAt: null,
            status: "CONFIRMED",
            format: "FIVE_V_FIVE",
            score: null,
            stream: { provider: "YOUTUBE", ref: "xYz01234567" },
          },
        ],
        nextCursor: null,
      };
    return respond(url);
  });
  try {
    assert.equal(
      (await view.findByRole("link", { name: "Open match" })).getAttribute("href"),
      "/teams/games/game",
    );
    rtl.fireEvent.click(view.getByRole("button", { name: "Watch Alpha · Beta" }));
    assert.match(
      view.getByTitle("Alpha · Beta, live").getAttribute("src") ?? "",
      /youtube-nocookie\.com\/embed\//,
    );
    assert.ok(calls.some((url) => url.endsWith("/api/public/v1/arena/live")));
  } finally {
    rtl.cleanup();
  }
});

test("Leaderboard opens Matches by default and serves full-country filters only on fixture views", async () => {
  const requests: string[] = [];
  const { view, rtl } = await openArena(null, "/arena", (url) => {
    requests.push(url);
    if (url.endsWith("/leaderboard/athletes"))
      return {
        items: [
          {
            username: "runner",
            displayName: "Ada Runner",
            photoUrl: null,
            score: null,
            sports: ["RUNNING"],
            athleteHref: "passport",
            wins: 1,
            losses: 1,
            played: 2,
            positions: [],
            team: null,
          },
        ],
        nextCursor: null,
      };
    return respond(url);
  });
  try {
    await view.findByRole("heading", { name: "Matches" });
    const country = view.getByRole("combobox", { name: "Match country" });
    assert.equal(rtl.within(country).getAllByRole("option").length, 251);
    rtl.fireEvent.change(country, { target: { value: "MA" } });
    await rtl.waitFor(() => {
      for (const feed of ["challenge-feed", "fixture-feed"]) {
        assert.ok(
          requests.some((url) => {
            const request = new URL(url, "https://hooma.test");
            return (
              request.pathname.endsWith(feed) &&
              request.searchParams.get("venueCountry") === "MA" &&
              !request.searchParams.has("country")
            );
          }),
        );
      }
    });
    rtl.fireEvent.click(view.getByRole("link", { name: "Table", exact: true }));
    await view.findByRole("heading", { name: "Team standings" });
    const teamCountry = view.getByRole("combobox", { name: "Team country" });
    assert.equal(rtl.within(teamCountry).getAllByRole("option").length, 251);
    assert.equal((teamCountry as HTMLSelectElement).value, "MA");
    await rtl.waitFor(() =>
      assert.ok(
        requests.some((url) => {
          const request = new URL(url, "https://hooma.test");
          return (
            request.pathname.endsWith("/leaderboard/table") &&
            request.searchParams.get("country") === "MA" &&
            !request.searchParams.has("venueCountry")
          );
        }),
      ),
    );
    rtl.fireEvent.click(view.getByRole("link", { name: "Athletes", exact: true }));
    await view.findByRole("heading", { name: "Athletes", exact: true });
    assert.equal(view.queryByRole("combobox", { name: "Match country" }), null);
    assert.equal(view.queryByRole("combobox", { name: "Team country" }), null);
    const row = await view.findByRole("link", { name: /Ada Runner/ });
    assert.equal(row.getAttribute("href"), "/arena/athletes/runner");
    assert.ok(rtl.within(row).getByText("Running"));
    assert.equal(row.querySelector(".leaderboard-rating"), null);
    assert.equal(row.querySelector(".leaderboard-rank"), null);
    assert.ok(rtl.within(row).getByText(/50% win rate/));
  } finally {
    rtl.cleanup();
  }
});

test("Leaderboard table uses the canonical Team crest and opens its Team page", async () => {
  const team = {
    id: "home",
    name: "Home Team",
    badgeUrl: "/api/public/v1/teams/home/identity/badge/content",
  };
  const { view, rtl } = await openArena(null, "/arena?view=table", (url) => {
    if (url.includes("/leaderboard/table?"))
      return {
        items: [
          {
            rank: 1,
            team,
            played: 1,
            won: 1,
            drawn: 0,
            lost: 0,
            goalsFor: 2,
            goalsAgainst: 1,
            goalDifference: 1,
            points: 3,
            lastFive: ["W"],
          },
        ],
      };
    return respond(url);
  });
  try {
    const crest = await view.findByRole("img", { name: "Home Team crest" });
    assert.equal(crest.getAttribute("src"), team.badgeUrl);
    assert.equal(crest.closest("a")?.getAttribute("href"), "/teams/home");
    assert.ok(view.getByText("Home Team"));
  } finally {
    rtl.cleanup();
  }
});

test("Leaderboard Upcoming excludes elapsed unfinished matches and preserves live and actual results", async () => {
  const home = { id: "home", name: "Home Team", badgeUrl: null };
  const away = { id: "away", name: "Away Team", badgeUrl: null };
  const common = {
    kind: "tournament",
    gameId: null,
    tournament: { id: "t1", name: "Cup", round: 1 },
    home,
    away,
    format: "FIVE_V_FIVE",
    status: "CONFIRMED",
    stream: null,
    score: null,
    inProgress: false,
  };
  const { view, rtl } = await openArena(null, "/arena", (url) => {
    if (url.includes("/tournaments/fixture-feed")) {
      if (url.includes("venueCountry=TN")) return { items: [], nextCursor: null };
      return {
        items: [
          { ...common, id: "expired", startsAt: new Date(Date.now() - 86400000).toISOString() },
          { ...common, id: "future", startsAt: new Date(Date.now() + 86400000).toISOString() },
          {
            ...common,
            id: "live",
            startsAt: new Date(Date.now() - 3600000).toISOString(),
            inProgress: true,
          },
          {
            ...common,
            id: "result",
            startsAt: new Date(Date.now() - 86400000).toISOString(),
            status: "COMPLETED",
            score: { home: 2, away: 1 },
          },
        ],
        nextCursor: null,
      };
    }
    if (url.includes("/teams/challenge-feed")) return { items: [], nextCursor: null };
    return respond(url);
  });
  try {
    await rtl.waitFor(() =>
      assert.equal(view.container.querySelectorAll(".leaderboard-match").length, 3),
    );
    rtl.fireEvent.click(view.getByRole("button", { name: "Upcoming" }));
    assert.equal(
      view.container.querySelector(".leaderboard-match")?.getAttribute("href"),
      "/tournaments/t1/matches/future",
    );
    assert.equal(view.container.querySelectorAll(".leaderboard-match").length, 1);
    rtl.fireEvent.click(view.getByRole("button", { name: "Live" }));
    assert.equal(
      view.container.querySelector(".leaderboard-match")?.getAttribute("href"),
      "/tournaments/t1/matches/live",
    );
    rtl.fireEvent.click(view.getByRole("button", { name: "Results" }));
    assert.equal(
      view.container.querySelector(".leaderboard-match")?.getAttribute("href"),
      "/tournaments/t1/matches/result",
    );
    rtl.fireEvent.change(view.getByRole("combobox", { name: "Match country" }), {
      target: { value: "TN" },
    });
    await view.findByText("No fixtures with confirmed venue country match these filters.");
    assert.equal(view.container.querySelectorAll(".leaderboard-match").length, 0);
  } finally {
    rtl.cleanup();
  }
});

test("Leaderboard player identity opens the supplied Player Card without leaving the ranking", async () => {
  const Card: PlayerCardWindow = ({ presentation, onClose }) =>
    createElement(
      "div",
      { role: "dialog", "aria-label": presentation.username },
      presentation.displayName,
      createElement("button", { onClick: onClose }, "Close card"),
    );
  const { view, rtl, path } = await openArena(
    null,
    "/arena?view=players",
    (url) => {
      if (url.endsWith("/leaderboard/players")) {
        return {
          items: ["ana", "bo"].map((username, index) => ({
            username,
            displayName: username === "ana" ? "Ana Player" : "Bo Player",
            photoUrl: null,
            score: 90 - index,
            sports: [],
            athleteHref: "profile",
            wins: 0,
            losses: 0,
            played: 0,
            positions: ["GK"],
            team: null,
          })),
          nextCursor: null,
        };
      }
      return respond(url);
    },
    undefined,
    "16+",
    Card,
  );
  try {
    const first = await view.findByRole("button", { name: /Ana Player/ });
    rtl.fireEvent.click(rtl.within(first).getByText("Ana Player"));
    assert.ok(view.getByRole("dialog", { name: "ana" }));
    assert.equal(path(), "/arena?view=players");
    rtl.fireEvent.click(view.getByRole("button", { name: "Close card" }));
    assert.equal(view.queryByRole("dialog"), null);
    const second = view.getByRole("button", { name: /Bo Player/ });
    rtl.fireEvent.click(second.querySelector(".leaderboard-avatar")!);
    assert.ok(view.getByRole("dialog", { name: "bo" }));
    assert.equal(path(), "/arena?view=players");
  } finally {
    rtl.cleanup();
  }
});
