import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { TournamentViewerTeamStats } from "@hooma/contracts/tournaments";

test("Tournament inline and console stats share a read; only a tracked zero is shown as zero", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { render, within, cleanup, waitFor } = await import("@testing-library/react");
  const { TournamentBroadcastStats, TournamentTeamTotals, TournamentTeamTotalsDetails } =
    await import("../packages/frontend/src/tournaments/TournamentTeamTotals");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  let reads = 0;
  const seed = {
    appearances: 1,
    goals: 1,
    assists: null,
    yellowCards: 2,
    redCards: 0,
    fouls: 0,
    substitutions: null,
  };
  const load = async (): Promise<TournamentViewerTeamStats> => {
    reads += 1;
    return {
      tournamentId: "cup",
      tournamentMatchId: "fixture",
      tracked: true,
      live: true,
      events: [
        {
          id: "goal",
          kind: "GOAL",
          side: "HOME",
          cardKind: null,
          clockSeconds: 4,
          periodNumber: 1,
        },
      ],
      home: { ...seed, goals: reads },
      away: null,
    };
  };
  const teams = { homeName: "Mint", awayName: "Amber" };
  const match = (focused: boolean, refreshKey: string, accountId: string | null = "viewer") =>
    React.createElement(HoomaIdentityScope, {
      accountId,
      children: React.createElement(TournamentTeamTotals, {
        load,
        refreshKey,
        children: React.createElement(
          React.Fragment,
          null,
          React.createElement(
            "div",
            { "data-mode": focused ? "console" : "inline", key: focused ? "console" : "inline" },
            React.createElement(TournamentBroadcastStats, teams),
          ),
          React.createElement(TournamentTeamTotalsDetails, {
            ...teams,
            completed: false,
            showEvents: true,
          }),
        ),
      }),
    });
  try {
    const page = render(match(false, "rev1"));
    const strip = await page.findByRole("table", { name: "Live match stats" });
    const scoreRows = within(strip).getAllByRole("row");
    assert.deepEqual(
      scoreRows.map((row) => row.textContent),
      ["MintAmber", "1Goals—", "0Fouls—", "20Cards—"],
    );
    assert.equal(within(strip).queryByRole("rowheader", { name: "Substitutions" }), null);
    assert.ok(page.getByText("Full stats and events"));
    assert.equal(reads, 1);

    page.rerender(match(true, "rev1"));
    assert.ok(
      page.getByRole("table", { name: "Live match stats" }).closest('[data-mode="console"]'),
    );
    assert.equal(reads, 1);
    page.rerender(match(true, "rev2"));
    await waitFor(() =>
      assert.equal(
        within(page.getByRole("table", { name: "Live match stats" }))
          .getByRole("rowheader", { name: "Goals" })
          .closest("tr")?.textContent,
        "2Goals—",
      ),
    );
    assert.equal(reads, 2);

    page.rerender(match(true, "rev2", null));
    // A signed-out spectator never sees the previous account's copy; the same totals are read again for them.
    assert.equal(page.queryByRole("table", { name: "Live match stats" }), null);
    const spectator = await page.findByRole("table", { name: "Live match stats" });
    assert.match(spectator.textContent!, /3Goals—/);
    assert.equal(reads, 3);
  } finally {
    cleanup();
    dom.window.close();
  }
});
