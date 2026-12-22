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

type MountOptions = { canSee?: boolean; formations?: unknown[]; view?: unknown };

async function mountBuilder(editableTeams: ("A" | "B")[], options: MountOptions = {}) {
  const canSee = options.canSee ?? true;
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
  const saved: Record<string, unknown>[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    if (init?.method === "POST") {
      saved.push(JSON.parse(String(init.body)));
      return json({});
    }
    if (url.pathname === "/api/v1/play/matches/e1" && canSee) {
      return json({
        id: "e1",
        type: "PLAY",
        title: "Open Five",
        playDetails: { format: "FIVE_V_FIVE" },
      });
    }
    if (url.pathname === "/api/v1/events/e1/lineup" && canSee)
      return json(options.view ?? lineup(editableTeams));
    if (url.pathname === "/api/v1/events/e1/formations") return json(options.formations ?? []);
    return new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  await (await import("@hooma/ui")).setInterfaceProduct("play");
  const { FormationBuilderPage } =
    await import("../packages/frontend/src/events/FormationBuilderPage.tsx");
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(FormationBuilderPage, {
        eventId: "e1",
        PlayerCard: ({ player }: { player: { userId: string } }) =>
          React.createElement("p", { "data-testid": "card" }, `card ${player.userId}`),
      }),
    ),
  );
  return {
    view,
    calls,
    saved,
    waitFor,
    fireEvent,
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
    await page.waitFor(() => page.view.getAllByText("Ana Saleh"));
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
  const page = await mountBuilder([], { canSee: false });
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

test("a viewer gets the confirmed roster in the builder, with User Card taps", async () => {
  const page = await mountBuilder([]);
  try {
    await page.waitFor(() => page.view.getByRole("button", { name: /Bilel Trabelsi/ }));
    assert.equal(page.view.container.querySelectorAll(".play-roster").length, 1);
    page.fireEvent.click(page.view.getByRole("button", { name: /Bilel Trabelsi/ }));
    assert.ok(page.view.getByTestId("card").textContent?.includes("u2"));
  } finally {
    page.close();
  }
});

test("an empty slot names its position once; an assigned slot keeps badge and name", async () => {
  const page = await mountBuilder([]);
  try {
    await page.waitFor(() => page.view.getAllByText("Ana Saleh"));
    const slots = [...page.view.container.querySelectorAll(".formation-slot")];
    const empty = slots.filter((item) => item.getAttribute("data-assigned") === "false");
    assert.equal(empty.length, 8);
    for (const item of empty) {
      assert.equal(item.textContent, "ANY");
      assert.equal(item.querySelector(".formation-slot__position, .formation-slot__name"), null);
    }
    const keeper = slots.find((item) => item.getAttribute("data-assigned") === "true");
    assert.equal(keeper?.querySelector(".formation-slot__position")?.textContent, "GK");
    assert.equal(keeper?.querySelector(".formation-slot__name")?.textContent, "Ana Saleh");
  } finally {
    page.close();
  }
});

test("saving a reloaded lineup sends the saved name, publish state and coordinates", async () => {
  const view = lineup(["A", "B"]);
  view.slots = view.slots.map((item) => ({ ...item, x: item.x + 0.5 }));
  const record = (name: string, published: boolean) => ({
    id: name,
    name,
    format: "FIVE_V_FIVE",
    published,
    slots: view.slots,
  });
  const page = await mountBuilder(["A", "B"], {
    view,
    formations: [record("Cup final", false), record("Older", true)],
  });
  try {
    await page.waitFor(() => page.view.getByRole("button", { name: /save/i }));
    assert.equal(page.view.container.querySelectorAll(".formation-history article").length, 1);
    assert.equal(page.view.queryByText("Older"), null);
    page.fireEvent.click(page.view.getByRole("button", { name: /save/i }));
    await page.waitFor(() => assert.equal(page.saved.length, 1));
    assert.equal(page.saved[0]?.name, "Cup final");
    assert.equal(page.saved[0]?.published, false);
    const key = (item: Record<string, unknown>) =>
      [item.team, item.position, item.x, item.y, item.userId].join();
    assert.deepEqual(
      (page.saved[0]?.slots as Record<string, unknown>[]).map(key).sort(),
      view.slots.map(key).sort(),
    );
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
