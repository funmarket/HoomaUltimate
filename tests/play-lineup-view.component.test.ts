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

const KEYS = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];

const player = (userId: string, displayName: string) => ({
  userId,
  status: "CONFIRMED",
  presentation: { displayName, username: displayName.toLowerCase(), photoUrl: null },
});

function slot(team: "A" | "B", position: string, index: number, userId: string | null) {
  return { team, position, label: `${team}${index + 1}`, x: 10 + index * 10, y: 50, userId };
}

const lineup = (editableTeams: ("A" | "B")[]) => ({
  format: "FIVE_V_FIVE",
  slots: [
    slot("A", "GK", 0, "u1"),
    ...[1, 2, 3, 4].map((index) => slot("A", "ANY", index, null)),
    slot("B", "GK", 0, "u2"),
    ...[1, 2, 3, 4].map((index) => slot("B", "ANY", index, null)),
  ],
  players: [player("u1", "Ana Saleh"), player("u2", "Bilel Trabelsi")],
  editableTeams,
});

const json = (value: unknown) =>
  new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

async function mountBuilder(editableTeams: ("A" | "B")[], canSee = true) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/events/e1/formation",
  });
  const previous = new Map(
    [...KEYS, "FormData", "React"].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  for (const key of KEYS) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    if (url.pathname === "/api/v1/play/matches/e1" && canSee) {
      return json({
        id: "e1",
        type: "PLAY",
        title: "Open Five",
        playDetails: { format: "FIVE_V_FIVE" },
      });
    }
    if (url.pathname === "/api/v1/events/e1/lineup" && canSee) return json(lineup(editableTeams));
    if (url.pathname === "/api/v1/events/e1/formations") return json([]);
    return new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  await (await import("@hooma/ui")).setInterfaceProduct("play");
  const { FormationBuilderPage } =
    await import("../packages/frontend/src/events/FormationBuilderPage.tsx");
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(FormationBuilderPage, { eventId: "e1" }),
    ),
  );
  return {
    view,
    calls,
    waitFor,
    close() {
      cleanup();
      globalThis.fetch = originalFetch;
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
      dom.window.close();
    },
  };
}

test("a player sees the saved lineup by name with no pickers, bench or Save", async () => {
  const page = await mountBuilder([]);
  try {
    await page.waitFor(() => page.view.getByText("Ana Saleh"));
    assert.equal(page.view.container.querySelectorAll("select").length, 0);
    assert.equal(page.view.queryByRole("button", { name: /save/i }), null);
    assert.equal(page.view.container.querySelectorAll(".formation-bench").length, 0);
    assert.ok(!page.calls.some((path) => path.endsWith("/manage")));
    assert.ok(page.calls.includes("/api/v1/events/e1/lineup"));
    assert.ok(!page.calls.includes("/api/v1/events/e1/formations"));
  } finally {
    page.close();
  }
});

test("the organizer gets pickers for both teams and the Save control", async () => {
  const page = await mountBuilder(["A", "B"]);
  try {
    await page.waitFor(() => page.view.getAllByText("Ana Saleh").length > 0);
    assert.equal(page.view.container.querySelectorAll(".formation-pitches select").length, 10);
    assert.ok(page.view.getByRole("button", { name: /save/i }));
    assert.ok(page.calls.includes("/api/v1/events/e1/formations"));
  } finally {
    page.close();
  }
});

test("a game that cannot be loaded shows the error and no default pitch", async () => {
  const page = await mountBuilder([], false);
  try {
    await page.waitFor(() =>
      assert.ok(page.view.container.querySelector(".formation-builder .error")),
    );
    assert.equal(page.view.container.querySelectorAll(".formation-team").length, 0);
    assert.equal(page.view.queryByRole("button", { name: /save/i }), null);
  } finally {
    page.close();
  }
});

test("the game page player list opens the injected User Card for a player", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/events/e1",
  });
  const previous = new Map(
    [...KEYS, "React"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of KEYS) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  await (await import("@hooma/ui")).setInterfaceProduct("play");
  const { PlayRoster } = await import("../packages/frontend/src/events/PlayRoster.tsx");
  function StubCard({
    player,
  }: {
    readonly player: { presentation: { displayName: string } | null };
  }) {
    return React.createElement("aside", null, `card:${player.presentation?.displayName}`);
  }
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PlayRoster, {
          players: lineup([]).players,
          PlayerCard: StubCard,
        }),
      ),
    );
    fireEvent.click(view.getByRole("button", { name: /Ana Saleh/ }));
    await waitFor(() => view.getByText("card:Ana Saleh"));
  } finally {
    cleanup();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
