import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const listing = {
  id: "l1",
  lookingForGame: true,
  lookingForTeam: true,
  updatedAt: "2026-12-26T10:00:00.000Z",
  attendance: { recorded: 0, attended: 0, rate: null },
  pitchYellowCard: false,
  presentation: { username: "bo", displayName: "Bo", photoUrl: null, bio: null },
};
const me = {
  id: "u1",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
};

async function openPlayers(respond: (path: string, init?: RequestInit) => unknown) {
  // jsdom has no layout, so no scrolling.
  const scroll = () => undefined;
  const { React, rtl } = await openFlowDom((url, init) => {
    const { pathname } = new URL(url);
    if (pathname.endsWith("/player-listings")) return { items: [listing] };
    if (pathname.endsWith("/player-actions")) return { teamOffers: [], eventInvites: [] };
    if (pathname.endsWith("/me") && !pathname.includes("phone")) return me;
    return respond(pathname, init) ?? { items: [], nextCursor: null };
  });
  (
    globalThis as unknown as { window: { HTMLElement: typeof HTMLElement } }
  ).window.HTMLElement.prototype.scrollIntoView = scroll;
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
        React.createElement(PlayPage),
      ),
    ),
  );
  rtl.fireEvent.click(await view.findByRole("tab", { name: "Players" }));
  return { rtl, view };
}

test("with no Team, Offer a spot asks to create one and Cancel just closes", async () => {
  const { rtl, view } = await openPlayers((path) =>
    path.endsWith("/recruiting-teams") ? [] : undefined,
  );
  try {
    rtl.fireEvent.click(await view.findByRole("button", { name: "Offer a spot" }));
    const popup = await view.findByRole("dialog", { name: "Create team" });
    assert.equal(
      rtl.within(popup).getByRole("link", { name: "Create team" }).getAttribute("href"),
      "/teams/new",
    );
    rtl.fireEvent.click(rtl.within(popup).getByRole("button", { name: "Cancel" }));
    assert.equal(view.queryByRole("dialog"), null);
  } finally {
    rtl.cleanup();
  }
});

test("with no match to run, Invite asks to create one", async () => {
  const { rtl, view } = await openPlayers((path) =>
    path.endsWith("/managed-events") ? [] : undefined,
  );
  try {
    rtl.fireEvent.click(await view.findByRole("button", { name: "Invite" }));
    const popup = await view.findByRole("dialog", { name: "Create match" });
    assert.equal(
      rtl.within(popup).getByRole("link", { name: "Create match" }).getAttribute("href"),
      "/events/new",
    );
  } finally {
    rtl.cleanup();
  }
});

test("offering a spot to someone already on the Team says so in a popup", async () => {
  const { rtl, view } = await openPlayers((path, init) => {
    if (path.endsWith("/recruiting-teams")) return [{ id: "t1", name: "Rovers" }];
    if (init?.method === "POST")
      return Response.json(
        {
          error: {
            code: "TEAM_PLAYER_ALREADY_ACTIVE",
            message: "This player is already on the Team",
          },
        },
        { status: 409 },
      );
    return undefined;
  });
  try {
    rtl.fireEvent.click(await view.findByRole("button", { name: "Offer a spot" }));
    rtl.fireEvent.click(await view.findByRole("button", { name: "Send offer" }));
    const popup = await view.findByRole("dialog");
    assert.match(popup.textContent!, /already on the Team/);
    rtl.fireEvent.click(rtl.within(popup).getByRole("button", { name: "OK" }));
    assert.equal(view.queryByRole("dialog"), null);
    assert.equal(view.queryByRole("button", { name: "Send offer" }), null, "the card closes too");
  } finally {
    rtl.cleanup();
  }
});
