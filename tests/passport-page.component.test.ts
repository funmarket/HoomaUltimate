import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type { MeResponse } from "@hooma/contracts";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    return url.endsWith(".css")
      ? { format: "module", source: "", shortCircuit: true }
      : nextLoad(url, context);
  },
});

const me: MeResponse = {
  id: "user-1",
  presentation: { username: "sami", displayName: "Sami", photoUrl: null, bio: null },
  transports: ["web"],
  platformRoles: [],
  managerCapabilities: [],
  communities: [{ id: "c1", name: "Lac", slug: "lac", role: "FOUNDER" }] as never,
  teams: [],
};
const player = { skillLevel: "MIXED", preferredPositions: ["GK"], overallRating: 50 };
const identities = ["PLAYER", "REFEREE"];
const publicProfile = (username: string) => ({
  presentation: { username, displayName: username, photoUrl: null, bio: "Plays on Fridays" },
  identities,
  player,
  teams: [{ id: "t1", name: "Raiders", slug: "raiders", badgeUrl: null }],
  refereeHireAvailable: true,
});

const driverCard = {
  driver: { displayName: "Nadia", username: "nadia" },
  vehicle: { make: "Peugeot", model: "308", year: 2021, color: "White", registrationCountry: "TN" },
  registrationPlate: "TEST 2048",
  verifiedDriver: false,
  registrationComplete: true,
  displayPolicyAccepted: true,
  statistics: { completedRides: 4, confirmedReturningPassengers: 1, completionRate: 80 },
  displayPhotos: [],
};

async function open(
  path: string,
  signedIn: boolean,
  card: typeof driverCard | null = null,
  setup = true,
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [name, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    MutationObserver: dom.window.MutationObserver,
    getComputedStyle: dom.window.getComputedStyle,
    IS_REACT_ACT_ENVIRONMENT: true,
  }))
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (card && url.endsWith("/card")) return json({ card });
    if (url.endsWith("/arena/passport"))
      return json({
        fields: { sports: setup ? ["FOOTBALL"] : [], published: setup },
        enrollment: { enrolled: setup },
      });
    if (url.includes("/rides/")) return json({ error: { message: "Ride is down" } }, 503);
    if (url.endsWith("/auth/session")) return json(signedIn ? me : null);
    if (url.endsWith("/api/v1/me/profile"))
      return json({
        id: me.id,
        presentation: me.presentation,
        identities: setup ? identities : [],
        player: setup ? player : null,
      });
    if (url.endsWith("/officiating/records/me"))
      return json({
        trackedMatches: 3,
        liveMatches: 0,
        playedMatches: 3,
        goals: 0,
        assists: 1,
        fouls: 0,
        yellowCards: 0,
        redCards: 0,
        playingSeconds: null,
        hoomaScore: 50,
      });
    const name = /\/v1\/profiles\/([^/?]+)$/.exec(url)?.[1];
    if (name) return json(publicProfile(name));
    return json({ items: [], places: [], nextCursor: null });
  }) as typeof fetch;
  const { cleanup, fireEvent, render, waitFor, within } = await import("@testing-library/react");
  const { MemoryRouter, Route, Routes } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AccountProvider } = await import("../apps/web/src/account/AccountProvider");
  const { ProfilePage } = await import("../apps/web/src/profile/ProfilePage");
  const { PublicProfilePage } = await import("../apps/web/src/profile/PublicProfilePage");
  const h = React.createElement;
  const view = render(
    h(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } } as never,
      h(
        AccountProvider,
        null,
        h(
          MemoryRouter,
          { initialEntries: [path] },
          h(
            Routes,
            null,
            h(Route, { path: "/profile", element: h(ProfilePage) }),
            h(Route, {
              path: "/profile/:username",
              element: h(PublicProfilePage, { username: path.split("/")[2] ?? "" }),
            }),
          ),
        ),
      ),
    ),
  );
  return { view, waitFor, fireEvent, within, close: () => (cleanup(), dom.window.close()) };
}

const links = (root: HTMLElement) =>
  [...root.querySelectorAll("a")].map((link) => link.getAttribute("href") ?? "");

test("my own page is My Profile, with every owner control and no duplicate page links", async () => {
  const { view, waitFor, close } = await open("/profile?view=passport", true);
  try {
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "My Profile" })));
    await waitFor(() => assert.ok(view.getByText("Football records")));
    const shortcuts = view.getByRole("navigation", { name: "Profile shortcuts" });
    assert.deepEqual(
      [...shortcuts.children].map((item) => item.textContent),
      ["Edit Profile"],
    );
    assert.ok(view.getByRole("link", { name: "Manage Lac" }));
    assert.equal(view.queryByText("Public Preview"), null);
    assert.ok(!links(view.container).some((href) => /view=passport|^\/profile\/sami/.test(href)));
    const matches = view.getByText("Matches").parentElement!.querySelector("dd")!;
    assert.equal(matches.textContent, "3");
    assert.equal(
      view.container.querySelector(".profile-crest")!.getAttribute("src"),
      "/brand/hooma-play-more.webp",
    );
  } finally {
    close();
  }
});

test("another person's page has the same look without owner controls, even when Ride is down", async () => {
  const { view, waitFor, close } = await open("/profile/nadia", true);
  try {
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "Profile" })));
    for (const block of [
      ".profile-stadium-heading",
      ".profile-home-identity",
      ".profile-identity-chips",
      ".profile-home-stats",
      ".profile-command-rail",
      ".referee-profile-card",
    ])
      assert.ok(view.container.querySelector(block), block);
    assert.ok(view.getByText("Raiders"));
    assert.ok(view.getByText("Plays on Fridays"));
    assert.ok(links(view.container).includes("/referee/center/desk?hireReferee=nadia"));
    for (const owned of [
      "Edit Profile",
      "Football records",
      "My HOOMA",
      "Edit profile identity",
      "Your next move",
    ])
      assert.equal(view.queryByText(owned), null, owned);
    assert.ok(!links(view.container).some((href) => /edit=1|\/admin|\/edit$/.test(href)));
    assert.equal(view.container.querySelector(".profile-portrait-camera"), null);
    assert.equal(view.container.querySelector(".passport-driver"), null);
  } finally {
    close();
  }
});

test("opening my own public address shows my own page", async () => {
  const { view, waitFor, close } = await open("/profile/sami", true);
  try {
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "My Profile" })));
  } finally {
    close();
  }
});

test("a driver's page has their Driver Card, and only visitors can plan a trip with them", async () => {
  for (const [path, signedIn] of [
    ["/profile/nadia", true],
    ["/profile/nadia", false],
    ["/profile", true],
  ] as const) {
    const { view, waitFor, close } = await open(path, signedIn, driverCard);
    try {
      await waitFor(() => assert.ok(view.container.querySelector(".passport-driver")));
      assert.ok(view.getByText("TEST 2048"));
      assert.equal(
        links(view.container).includes("/rides/request?driver=nadia"),
        path !== "/profile",
      );
    } finally {
      close();
    }
  }
});

test("Your next move opens the saved features or their real setup destinations", async () => {
  for (const setup of [true, false]) {
    const { view, fireEvent, within, close } = await open("/profile", true, null, setup);
    try {
      const moves = within(await view.findByRole("region", { name: "Your next move" }));
      for (const [name, status, label, to] of [
        [
          "Player Card",
          setup ? "Set up" : "Not set up yet",
          setup ? "Open Player Card" : "Set up Player Card",
          setup ? null : "/profile?edit=1#profile-identity-player",
        ],
        [
          "Athlete Passport",
          setup ? "Published" : "Not set up yet",
          setup ? "Open Athlete Passport" : "Set up Athlete Passport",
          setup ? "/arena/athletes/sami" : "/arena/athletes/sami?edit=1",
        ],
        [
          "Arena Gladiator",
          setup ? "Set up" : "Not set up yet",
          setup ? "Open Arena" : "Join Arena",
          "/arena/gladiators",
        ],
        [
          "Driver",
          "Setup status unavailable",
          "Manage Driver Card",
          "/profile/driver-card/register",
        ],
        [
          "Referee",
          setup ? "Set up" : "Not set up yet",
          setup ? "Referee Center" : "Set up referee identity",
          setup ? "/referee/center/desk" : "/profile?edit=1#profile-identity-referee",
        ],
      ] as const) {
        const tile = moves.getByRole("button", { name, exact: true });
        fireEvent.click(tile);
        assert.equal(tile.getAttribute("aria-expanded"), "true");
        await moves.findByText(status, { selector: '[role="status"]' });
        const action = await moves.findByRole(to ? "link" : "button", { name: label });
        assert.equal(action.getAttribute("href"), to);
      }
    } finally {
      close();
    }
  }
});
