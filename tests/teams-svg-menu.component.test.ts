import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test, { afterEach } from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/teams",
});
for (const key of [
  "window",
  "document",
  "HTMLElement",
  "Element",
  "Node",
  "navigator",
  "Event",
  "MouseEvent",
]) {
  Object.defineProperty(globalThis, key, {
    value: dom.window[key],
    configurable: true,
    writable: true,
  });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const json = (value: unknown) =>
  new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

function makeChallenge(id: string) {
  return {
    id,
    challengerTeamId: "team-b",
    challengedTeamId: "team-a",
    status: "PENDING",
    format: "FIVE_V_FIVE",
    proposedAt: null,
    placeId: null,
    venueName: null,
    address: null,
    place: null,
    message: null,
    challengerTeam: { id: "team-b", name: "Beta" },
    challengedTeam: { id: "team-a", name: "Alpha" },
  };
}

afterEach(async () => {
  const testing = await import("@testing-library/react");
  testing.cleanup();
});

test("Teams artwork menu preserves all five actions and scopes the live Requests count by account", async () => {
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true });
  const testing = await import("@testing-library/react");
  const router = await import("react-router-dom");
  const frontend = await import("../packages/frontend/src/context.js");
  const { TeamsPage } = await import("../packages/frontend/src/teams/TeamsPage.js");

  const accounts = new Map<string, ReturnType<typeof makeChallenge>[]>([
    ["account-a", Array.from({ length: 12 }, (_, index) => makeChallenge(`challenge-${index}`))],
    ["account-b", []],
  ]);
  const games = ["Alpha", "Beta", "Gamma"].map((name) => ({
    id: name.toLowerCase(),
    status: "SCHEDULING",
    scheduledAt: null,
    homeTeam: { id: name, name },
    awayTeam: { id: "opponent", name: "Opponent" },
  }));
  let visibleGames = games;
  const requests: string[] = [];
  let finishPreviousRead!: (value: Response) => void;
  const previousRead = new Promise<Response>((resolve) => {
    finishPreviousRead = resolve;
  });

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const account = new Headers(init?.headers).get("x-test-account") ?? "account-a";
    requests.push(`${account} ${init?.method ?? "GET"} ${url.pathname}`);

    if (url.pathname === "/api/public/v1/auth/session")
      return json({
        id: account,
        presentation: { username: account, displayName: account, photoUrl: null, bio: null },
        transports: ["web"],
        interfaceLanguage: null,
        platformRoles: [],
        communities: [],
        athletesCommunities: [],
      });
    if (url.pathname === "/api/public/v1/teams") return json({ items: [], nextCursor: null });
    if (url.pathname === "/api/v1/teams/mine") return json([]);
    if (url.pathname === "/api/v1/teams/managed")
      return json([{ id: "team-a", name: "Alpha", slug: "alpha", badgeUrl: null }]);
    if (url.pathname === "/api/v1/teams/challenges/incoming")
      return account === "slow" ? previousRead : json(accounts.get(account) ?? []);
    if (url.pathname === "/api/v1/teams/challenges/outgoing") return json([]);
    if (url.pathname === "/api/v1/teams/games/discover")
      return json({
        games:
          account === "spectator"
            ? [games[2]]
            : account === "account-a"
              ? visibleGames.slice(0, 1)
              : [],
        nextCursor: null,
      });
    if (url.pathname === "/api/v1/teams/games")
      return json(
        account === "account-b" ? games.slice(1) : account === "spectator" ? [] : visibleGames,
      );
    if (url.pathname.startsWith("/api/v1/teams/challenges/") && url.pathname.endsWith("/accept")) {
      const id = url.pathname.split("/").at(-2);
      const challenge = accounts.get(account)?.find((row) => row.id === id);
      if (challenge) challenge.status = "ACCEPTED";
      return json({ ok: true });
    }
    if (url.pathname.includes("/page-banners/"))
      return json({ placementId: "TEAMS_TOP", enabled: false, slides: [] });
    return json({});
  }) as typeof fetch;

  const makeTree = (account: string) =>
    React.createElement(
      frontend.HoomaFrontendProvider,
      {
        transport: {
          baseUrl: "http://api.test",
          getHeaders: () => ({ "x-test-account": account }),
        },
      },
      React.createElement(
        router.MemoryRouter,
        { initialEntries: ["/teams"] },
        React.createElement(
          router.Routes,
          null,
          React.createElement(router.Route, {
            path: "/teams",
            element: React.createElement(TeamsPage),
          }),
          React.createElement(router.Route, {
            path: "/tournaments",
            element: React.createElement(TournamentTarget),
          }),
        ),
      ),
    );

  function TournamentTarget() {
    const navigate = router.useNavigate();
    return React.createElement(
      "main",
      null,
      "Tournament route loaded",
      React.createElement("button", { type: "button", onClick: () => navigate(-1) }, "Back"),
    );
  }

  const view = testing.render(makeTree("account-a"));
  const discover = view.getByRole("button", { name: "Discover" });
  const menu = view.getByRole("navigation", { name: "Teams sections" });
  await testing.waitFor(() => assert.equal(discover.getAttribute("aria-pressed"), "true"));
  await testing.waitFor(() => {
    assert.equal(menu.querySelector(".teams-menu__badge")?.textContent, "12");
    assert.ok(view.getByRole("button", { name: "Requests 12" }));
  });

  const artwork = menu.querySelector("svg");
  assert.equal(artwork?.getAttribute("viewBox"), "0 0 1970 376");
  assert.equal(artwork?.getAttribute("aria-hidden"), "true");
  assert.equal(artwork?.querySelector("image"), null);
  function selectedIcon() {
    return Array.from(menu.querySelectorAll("[data-icon][stroke]"), (node) =>
      node.getAttribute("data-icon"),
    );
  }
  assert.deepEqual(selectedIcon(), ["discover"]);
  assert.equal(menu.querySelectorAll("button").length, 4);
  assert.equal(menu.querySelectorAll("a").length, 1);
  assert.deepEqual(
    Array.from(menu.querySelectorAll("a, button"), (control) => control.getAttribute("aria-label")),
    ["Discover", "My Teams", "Tournaments", "Games", "Requests 12"],
  );
  const requestsButton = view.getByRole("button", { name: "Requests 12" });
  assert.equal(requestsButton.querySelector(".teams-menu__badge")?.textContent, "12");
  assert.match(
    readFileSync(new URL("../packages/frontend/src/teams/teams.css", import.meta.url), "utf8"),
    /\.teams-menu__badge\s*\{[^}]*pointer-events:\s*none;/,
  );

  for (const [name, icon] of [
    ["My Teams", "mine"],
    ["Games", "games"],
    ["Requests 12", "requests"],
    ["Discover", "discover"],
  ] as const) {
    const control = view.getByRole("button", { name });
    control.focus();
    assert.equal(dom.window.document.activeElement, control);
    testing.fireEvent.click(control);
    assert.deepEqual(selectedIcon(), [icon]);
    assert.equal(control.getAttribute("aria-pressed"), "true");
    for (const peer of menu.querySelectorAll<HTMLButtonElement>("button")) {
      if (peer !== control) assert.equal(peer.getAttribute("aria-pressed"), "false");
    }
    if (name === "My Teams") assert.ok(view.getByRole("region", { name: "Your Teams" }));
    if (name === "Games") assert.ok(view.getByRole("region", { name: "Team games" }));
    if (name === "Requests 12") assert.ok(view.getByRole("region", { name: "Team requests" }));
    if (name === "Discover") assert.ok(view.getByRole("searchbox", { name: "Search teams" }));
  }

  testing.fireEvent.click(view.getByRole("button", { name: "Requests 12" }));
  testing.fireEvent.click(view.getAllByRole("button", { name: "Accept" })[0]);
  await testing.waitFor(() => {
    assert.equal(menu.querySelector(".teams-menu__badge")?.textContent, "11");
    assert.equal(
      view.getByRole("button", { name: "Requests 11" }).getAttribute("aria-pressed"),
      "true",
    );
  });
  assert.ok(
    requests.some((entry) => entry.includes("POST /api/v1/teams/challenges/challenge-0/accept")),
  );
  assert.equal(
    view.getByRole("button", { name: "Requests 11" }).getAttribute("aria-pressed"),
    "true",
  );

  const gameOrder = () =>
    view.getAllByRole("link", { name: "View game" }).map((link) => link.getAttribute("href"));
  const pin = (name: string) => view.getByRole("button", { name: `Pin game: ${name} vs Opponent` });

  testing.fireEvent.click(view.getByRole("button", { name: "Games" }));
  assert.deepEqual(gameOrder(), ["/teams/games/alpha", "/teams/games/beta", "/teams/games/gamma"]);
  const requestsBeforePin = requests.length;
  pin("Beta").focus();
  testing.fireEvent.click(pin("Beta"));
  assert.equal(pin("Beta").getAttribute("aria-pressed"), "true");
  assert.equal(dom.window.document.activeElement, pin("Beta"));
  assert.deepEqual(gameOrder(), ["/teams/games/beta", "/teams/games/alpha", "/teams/games/gamma"]);
  testing.fireEvent.click(pin("Gamma"));
  assert.deepEqual(gameOrder(), ["/teams/games/gamma", "/teams/games/beta", "/teams/games/alpha"]);
  testing.fireEvent.click(pin("Gamma"));
  assert.deepEqual(gameOrder(), ["/teams/games/beta", "/teams/games/alpha", "/teams/games/gamma"]);
  assert.equal(requests.length, requestsBeforePin);

  view.rerender(makeTree("account-b"));
  assert.ok(view.getByRole("button", { name: "Requests" }));
  await testing.waitFor(() =>
    assert.ok(requests.includes("account-b GET /api/v1/teams/challenges/incoming")),
  );
  assert.equal(view.container.querySelector(".teams-menu__badge"), null);

  await testing.waitFor(() =>
    assert.deepEqual(gameOrder(), ["/teams/games/beta", "/teams/games/gamma"]),
  );
  assert.equal(pin("Beta").getAttribute("aria-pressed"), "false");
  view.rerender(makeTree("account-a"));
  await testing.waitFor(() =>
    assert.deepEqual(gameOrder(), [
      "/teams/games/beta",
      "/teams/games/alpha",
      "/teams/games/gamma",
    ]),
  );
  assert.equal(pin("Beta").getAttribute("aria-pressed"), "true");
  // The saved pin survives remount but never restores a game removed from the authorized read.
  visibleGames = games.filter((game) => game.id !== "beta");
  testing.fireEvent.click(view.getByRole("link", { name: "Tournaments" }));
  assert.ok(view.getByText("Tournament route loaded"));
  testing.fireEvent.click(view.getByRole("button", { name: "Back" }));
  await testing.waitFor(() => assert.ok(view.getByRole("button", { name: "Requests 11" })));
  assert.equal(view.container.querySelector(".teams-menu__badge")?.textContent, "11");

  testing.fireEvent.click(view.getByRole("button", { name: "Games" }));
  await testing.waitFor(() =>
    assert.deepEqual(gameOrder(), ["/teams/games/alpha", "/teams/games/gamma"]),
  );
  assert.equal(view.queryByRole("button", { name: "Pin game: Beta vs Opponent" }), null);
  assert.equal(view.queryByText("Pinned"), null);

  // A late member read must not replace a newer account's already displayed count.
  view.rerender(makeTree("slow"));
  await testing.waitFor(() =>
    assert.ok(requests.includes("slow GET /api/v1/teams/challenges/incoming")),
  );
  view.rerender(makeTree("account-a"));
  await testing.waitFor(() => assert.ok(view.getByRole("button", { name: "Requests 11" })));
  await testing.act(async () => {
    finishPreviousRead(json([makeChallenge("previous")]));
    await previousRead;
  });
  assert.equal(view.container.querySelector(".teams-menu__badge")?.textContent, "11");

  view.rerender(makeTree("spectator"));
  await testing.waitFor(() =>
    assert.ok(requests.includes("spectator GET /api/v1/teams/games/discover")),
  );
  await view.findByRole("link", { name: "Gamma vs Opponent" });

  testing.cleanup();
});
