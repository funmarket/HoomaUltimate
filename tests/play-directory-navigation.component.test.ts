import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const signedIn = {
  id: "member",
  presentation: { username: "amina", displayName: "Amina Referee", photoUrl: null, bio: null },
};
const referee = { username: "nadia", displayName: "Nadia Referee", photoUrl: null };
const player = {
  id: "player-listing",
  lookingForGame: true,
  lookingForTeam: true,
  updatedAt: "2026-12-29T10:00:00.000Z",
  attendance: { recorded: 0, attended: 0, rate: null },
  pitchYellowCard: false,
  presentation: { username: "sami", displayName: "Sami Player", photoUrl: null, bio: null },
};

async function mountPlay(
  account: typeof signedIn | null,
  directory: (url: URL) => unknown,
  prepareOffer?: () => unknown,
) {
  const reads: string[] = [];
  const requests: string[] = [];
  const { React, rtl } = await openFlowDom((url, init) => {
    const address = new URL(url);
    const path = address.pathname;
    requests.push(`${init?.method ?? "GET"} ${path}`);
    if (path.endsWith("/directory/referees")) {
      reads.push(address.search);
      return directory(address);
    }
    if (path.endsWith("/auth/session") || path.endsWith("/me")) return account;
    if (path.endsWith("/player-listings")) return { items: [player] };
    if (path.endsWith("/player-actions")) return { teamOffers: [], eventInvites: [] };
    if (path.endsWith("/player-listing")) return null;
    if (path.endsWith("/recruiting-teams")) return prepareOffer?.() ?? [];
    if (path.endsWith("/managed-events")) return [];
    return { items: [], nextCursor: null };
  });
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope.js");
  const { PlayPage } = await import("../packages/frontend/src/events/PlayPage.js");
  function PlayerOverlay() {
    return React.createElement("div", { role: "dialog", "aria-label": "Player card" });
  }
  const view = rtl.render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/play"] },
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(HoomaIdentityScope, {
          accountId: account?.id ?? null,
          children: React.createElement(PlayPage, { PlayerOverlay }),
        }),
      ),
    ),
  );
  const select = (name: string) => rtl.fireEvent.click(view.getByRole("tab", { name }));
  return { rtl, view, select, reads, requests };
}

test("the guest Players and Referees tabs render separate directories", async () => {
  let firstPageAttempts = 0;
  const { rtl, view, select, reads, requests } = await mountPlay(null, (url) => {
    if (url.searchParams.has("cursor")) {
      return {
        items: [{ username: "mona", displayName: "Mona Referee", photoUrl: null }],
        nextCursor: null,
      };
    }
    if (++firstPageAttempts === 1) return new Response(null, { status: 500 });
    return { items: [referee], nextCursor: referee.username };
  });

  try {
    await view.findByRole("tab", { name: "Games" });
    assert.deepEqual(
      view.getAllByRole("tab").map((tab) => tab.textContent),
      ["Games", "Players", "Referees", "Mine"],
    );
    assert.equal(view.getByRole("tab", { name: "Games" }).getAttribute("aria-selected"), "true");

    select("Players");
    await view.findByText(player.presentation.displayName);
    assert.equal(view.queryByRole("region", { name: "Referees" }), null);
    assert.deepEqual(reads, []);

    select("Referees");
    const directory = rtl.within(view.getByRole("region", { name: "Referees" }));
    assert.equal(view.queryByText(player.presentation.displayName), null);
    const retry = await directory.findByRole("button", { name: "Retry" });
    rtl.fireEvent.click(retry);
    const hire = await directory.findByRole("link", { name: "Hire" });
    assert.equal(hire.getAttribute("href"), "/referee/center/desk?hireReferee=nadia");
    assert.equal(
      directory.getByRole("link", { name: /Nadia Referee/ }).getAttribute("href"),
      "/profile/nadia",
    );
    assert.equal(directory.queryByRole("link", { name: "Open Referee Center" }), null);
    rtl.fireEvent.click(directory.getByRole("button", { name: "Load more" }));
    await directory.findByRole("link", { name: /Mona Referee/ });
    assert.deepEqual(reads, ["", "", "?cursor=nadia"]);

    select("Players");
    assert.equal(view.queryByRole("region", { name: "Referees" }), null);
    assert.deepEqual(reads, ["", "", "?cursor=nadia"]);
    assert.ok(!requests.some((call) => /identities\/referee|\/requests(?:\s|$)/.test(call)));
  } finally {
    rtl.cleanup();
  }
});

test("Referees keeps the member’s Center link and leaving Players clears its overlays", async () => {
  let resolveOffer: (teams: unknown) => void = () => undefined;
  const offer = new Promise((resolve) => {
    resolveOffer = resolve;
  });
  let offerReads = 0;
  const { rtl, view, select, reads } = await mountPlay(
    signedIn,
    () => ({
      items: [
        {
          username: signedIn.presentation.username,
          displayName: signedIn.presentation.displayName,
          photoUrl: null,
        },
        referee,
      ],
      nextCursor: null,
    }),
    () => {
      offerReads += 1;
      return offer;
    },
  );

  try {
    await view.findByRole("tab", { name: "Games" });
    select("Players");
    rtl.fireEvent.click(await view.findByRole("button", { name: /open Sami Player/i }));
    assert.ok(view.getByRole("dialog", { name: "Player card" }));
    const offerButton = view.getByRole<HTMLButtonElement>("button", { name: "Offer a spot" });
    await rtl.waitFor(() => assert.equal(offerButton.disabled, false));
    rtl.fireEvent.click(offerButton);
    await rtl.waitFor(() => assert.equal(offerReads, 1));
    select("Referees");
    assert.equal(view.queryByRole("dialog", { name: "Player card" }), null);
    const center = await view.findByRole("link", { name: "Open Referee Center" });
    assert.equal(center.getAttribute("href"), "/referee/center/desk");
    assert.equal(
      view.getByRole("link", { name: "Hire" }).getAttribute("href"),
      "/referee/center/desk?hireReferee=nadia",
    );
    assert.deepEqual(reads, [""]);

    select("Players");
    await rtl.act(async () => resolveOffer([{ id: "team-1", name: "Rovers" }]));
    assert.equal(view.queryByRole("button", { name: "Send offer" }), null);
    assert.equal(view.queryByRole("dialog", { name: "Player card" }), null);
    assert.deepEqual(reads, [""]);
  } finally {
    rtl.cleanup();
  }
});
