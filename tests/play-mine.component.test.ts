import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const me = {
  id: "u1",
  presentation: { username: "sami", displayName: "Sami", photoUrl: null, bio: null },
};
const game = (id: string, title: string, days: number) => ({
  id,
  title,
  description: null,
  startsAt: new Date(Date.now() + days * 86_400_000).toISOString(),
  venueName: "Court",
  address: null,
  place: null,
  capacity: 10,
  community: null,
  playDetails: { format: "FIVE_V_FIVE" },
  _count: { rsvps: 3, checkIns: 0 },
});

async function openMine(guestInvites: unknown[]) {
  let signedIn = false;
  const { React, rtl } = await openFlowDom((input) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/auth/session")) return me;
    if (url.pathname.endsWith("/player-listing")) return Response.json(null);
    if (url.pathname.endsWith("/player-actions")) {
      signedIn = true;
      return { teamOffers: [], eventInvites: [] };
    }
    if (url.searchParams.get("view") === "mine")
      return {
        items: [game("next", "Friday five", 2), game("old", "Last week", -3)],
        nextCursor: null,
      };
    if (url.pathname.endsWith("/guest-invites/incoming")) return guestInvites;
    if (url.pathname.endsWith("/incoming") || url.pathname.endsWith("/managed-events")) return [];
    return { items: [], nextCursor: null };
  });
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { PlayPage } = await import("../packages/frontend/src/events/PlayPage.js");
  const view = rtl.render(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(PlayPage, {
          PersonOverlay: ({ presentation }: { presentation: { username: string } }) =>
            React.createElement("div", { role: "dialog" }, `card of ${presentation.username}`),
        }),
      ),
    ),
  );
  await rtl.waitFor(() => assert.ok(signedIn));
  rtl.fireEvent.click(await view.findByRole("tab", { name: "Mine" }));
  await view.findByText("Friday five");
  return { rtl, view };
}

test("Mine shows one list at a time, and each past game offers Play again", async () => {
  const { rtl, view } = await openMine([]);
  try {
    assert.equal(view.queryByText("Last week"), null);
    assert.equal(view.queryByRole("link", { name: "Play again" }), null);
    assert.doesNotMatch(document.body.textContent!, /Go to Players|not listed/);
    rtl.fireEvent.click(view.getByRole("tab", { name: "Past" }));
    assert.ok(view.getByText("Last week"));
    assert.equal(view.queryByText("Friday five"), null);
    const again = view.getByRole("link", { name: "Play again" });
    assert.equal(again.getAttribute("href"), "/events/new?type=PLAY&replayFrom=old");
    assert.equal(again.closest("a.pickup-match-card-pro"), null, "not a link inside the card link");
    rtl.fireEvent.click(view.getByRole("tab", { name: "Invites" }));
    await view.findByText("No invites right now.");
  } finally {
    rtl.cleanup();
  }
});

test("Player Record opens your own card, and a waiting invite marks the Invites tab", async () => {
  const { rtl, view } = await openMine([
    { id: "i1", gameId: "g1", teamName: "Home FC", opponentName: "Away FC", scheduledAt: null },
  ]);
  try {
    await view.findByRole("tab", { name: "Invites, something waiting" });
    const panel = view.getByText("Home FC").closest('[role="tabpanel"]')!;
    assert.ok(panel.hasAttribute("hidden"), "invites stay behind their tab");
    assert.equal(panel.getAttribute("class"), null, "no layout class that would override hidden");
    rtl.fireEvent.click(view.getByRole("button", { name: "Player Record" }));
    assert.equal(view.getByRole("dialog").textContent, "card of sami");
  } finally {
    rtl.cleanup();
  }
});
