import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

test("Team Detail only fetches private bookings for a confirmed player or team role", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const React = await import("react");
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    React,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const { act, cleanup, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider, HoomaIdentityScope, TeamDetailPage } =
    await import("@hooma/frontend");
  const team = {
    id: "club",
    name: "Alpha FC",
    slug: "alpha",
    motto: null,
    city: null,
    houma: null,
    badgeUrl: null,
    bannerUrl: null,
    community: null,
    communityId: null,
    players: [
      { id: "roster", userId: "member", joinedAt: "2030-01-01", user: { presentation: null } },
    ],
    responsibilities: [{ userId: "coach", role: "COACH", user: { presentation: null } }],
  };
  const transport = { baseUrl: "http://api.test" };
  const bookings = "/api/v1/pitch/share-targets/team/club/bookings";
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const { pathname } = new URL(String(input));
    calls.push(pathname);
    const body =
      pathname === bookings
        ? {
            items: [
              {
                cardId: "card",
                placeName: "Training Ground",
                fieldName: "Pitch 1",
                startsAt: "2030-01-01T12:00:00Z",
                endsAt: "2030-01-01T13:00:00Z",
                timeZone: "Africa/Tunis",
                state: "CONFIRMED",
                format: "FIVE_V_FIVE",
                placeId: "pitch-1",
                sharedBy: { username: "coach", displayName: "Coach" },
              },
            ],
            canPin: false,
          }
        : pathname === "/api/public/v1/teams/club"
          ? team
          : pathname === "/api/public/v1/teams/club/season-statistics"
            ? {
                stats: {
                  team: { id: "club", name: "Alpha FC", badgeUrl: null },
                  played: 3,
                  won: 2,
                  drawn: 1,
                  lost: 0,
                  goalsFor: 7,
                  goalsAgainst: 3,
                  goalDifference: 4,
                  points: 7,
                  lastFive: ["W", "D", "W"],
                },
              }
            : [];
    return Response.json(pathname.includes("whistle") ? { items: [], remainingToday: 0 } : body);
  };
  const page = (accountId: string | null) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(HoomaIdentityScope, {
        accountId,
        children: React.createElement(
          MemoryRouter,
          null,
          React.createElement(TeamDetailPage, { teamId: team.id }),
        ),
      }),
    );
  try {
    const view = render(page("outsider"));
    await view.findByRole("heading", { name: "Alpha FC", level: 1 });
    const standings = await view.findByRole("region", { name: "Team standings" });
    await waitFor(() => assert.equal(standings.querySelectorAll("dd").length, 8));
    assert.equal(standings.querySelector("dd")?.textContent, "3");
    assert.equal(calls.filter((path) => path === bookings).length, 0);
    view.rerender(page("member"));
    await view.findByText(/Training Ground/);
    assert.equal(calls.filter((path) => path === bookings).length, 1);
    await act(() => view.rerender(page("outsider")));
    assert.equal(view.queryByText(/Training Ground/), null);
    assert.equal(calls.filter((path) => path === bookings).length, 1);
    view.rerender(page("coach"));
    await waitFor(() => assert.ok(view.queryByText(/Training Ground/)));
    assert.equal(calls.filter((path) => path === bookings).length, 2);
  } finally {
    cleanup();
    globalThis.fetch = original;
    dom.window.close();
  }
});
