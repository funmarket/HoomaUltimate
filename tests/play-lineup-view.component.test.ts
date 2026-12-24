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
  recordId: "r1",
  lineupManager: null as { userId: string | null; candidateIds: string[] } | null,
  name: "Matchday formation",
  published: true,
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

type MountOptions = {
  canSee?: boolean;
  formations?: unknown[];
  view?: unknown;
  saveError?: string;
  chat?: unknown[];
};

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
  const appointments: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    if (url.pathname === "/api/v1/events/e1/lineup-manager") {
      appointments.push(`${init?.method} ${init?.body ? String(init.body) : ""}`.trim());
      return json(init?.body ? JSON.parse(String(init.body)) : { userId: null });
    }
    if (init?.method === "POST") {
      const record = JSON.parse(String(init.body)) as Record<string, unknown>;
      saved.push(record);
      if (options.saveError)
        return new Response(JSON.stringify({ error: { code: options.saveError, message: "x" } }), {
          status: 409,
          headers: { "content-type": "application/json" },
        });
      return json({ id: "saved", ...record });
    }
    if (url.pathname === "/api/v1/events/e1/chat")
      return options.chat
        ? json(options.chat)
        : new Response(JSON.stringify({ error: { code: "EVENT_CHAT_FORBIDDEN", message: "x" } }), {
            status: 403,
            headers: { "content-type": "application/json" },
          });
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
    appointments,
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
    // One shared pool: every picker on both sides offers the same players, each usable once.
    const pickers = [
      ...page.view.container.querySelectorAll<HTMLSelectElement>(".formation-pitches select"),
    ];
    for (const picker of pickers) {
      const options = [...picker.options].filter((option) => option.value);
      assert.deepEqual(
        options.map((option) => option.value),
        ["u1", "u2"],
      );
      for (const option of options)
        assert.equal(option.disabled, option.value !== picker.value, "assigned once");
    }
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
    const slots = [...page.view.container.querySelectorAll(".formation-slot--game")];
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

test("the editor loads one record, even when another tab saved a different one", async () => {
  const view = { ...lineup(["A", "B"]), name: "Cup draft", published: false };
  view.slots = view.slots.map((item) => ({ ...item, x: item.x + 0.5 }));
  // What a second tab saved and published: none of it may leak into the editor's draft.
  const page = await mountBuilder(["A", "B"], {
    view,
    formations: [
      { id: "f2", name: "Other tab", format: "FIVE_V_FIVE", published: true, slots: [] },
    ],
  });
  try {
    await page.waitFor(() => page.view.getByRole("button", { name: /save/i }));
    assert.equal(page.view.container.querySelectorAll(".formation-history article").length, 1);
    assert.equal(page.view.queryByText("Other tab"), null);
    page.fireEvent.click(page.view.getByRole("button", { name: /save/i }));
    await page.waitFor(() => assert.equal(page.saved.length, 1));
    assert.equal(page.saved[0]?.name, "Cup draft");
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

test("the organizer appoints and removes a lineup manager from the joined players", async () => {
  const view = { ...lineup(["A", "B"]), lineupManager: { userId: null, candidateIds: ["u2"] } };
  const page = await mountBuilder(["A", "B"], { view });
  try {
    const select = await page.waitFor(
      () => page.view.getByLabelText("Lineup manager") as HTMLSelectElement,
    );
    assert.deepEqual(
      [...select.options].map((option) => option.textContent),
      ["No lineup manager", "Bilel Trabelsi"],
    );
    page.fireEvent.change(select, { target: { value: "u2" } });
    await page.waitFor(() => assert.equal(select.disabled, false));
    assert.equal(select.value, "u2");
    page.fireEvent.change(select, { target: { value: "" } });
    await page.waitFor(() => assert.equal(select.disabled, false));
    assert.equal(select.value, "");
    assert.deepEqual(page.appointments, ['PUT {"userId":"u2"}', "DELETE"]);
    assert.equal(page.saved.length, 0, "appointing saves no lineup");
  } finally {
    page.close();
  }
});

test("a manager edits both teams without the appointment control", async () => {
  const page = await mountBuilder(["A", "B"]);
  try {
    await page.waitFor(() => page.view.getByRole("button", { name: /save/i }));
    assert.equal(page.view.queryByLabelText("Lineup manager"), null);
    assert.equal(page.view.container.querySelectorAll(".formation-pitches select").length, 10);
    page.fireEvent.click(page.view.getByRole("button", { name: /save/i }));
    await page.waitFor(() => assert.equal(page.saved.length, 1));
    assert.equal(page.saved[0]?.baseRecordId, "r1");
  } finally {
    page.close();
  }
});

test("a newer save keeps the editor's changes and offers the latest lineup", async () => {
  const page = await mountBuilder(["A", "B"], { saveError: "EVENT_FORMATION_STALE" });
  try {
    await page.waitFor(() => page.view.getByRole("button", { name: /save/i }));
    const name = page.view.getByLabelText("Formation name") as HTMLInputElement;
    page.fireEvent.change(name, { target: { value: "My change" } });
    page.fireEvent.click(page.view.getByRole("button", { name: /save/i }));
    await page.waitFor(() => page.view.getByText(/newer lineup was saved/i));
    assert.equal(name.value, "My change");
    const reads = () => page.calls.filter((path) => path === "/api/v1/events/e1/lineup").length;
    assert.equal(reads(), 1);
    page.fireEvent.click(page.view.getByRole("button", { name: "Load the latest lineup" }));
    await page.waitFor(() => assert.equal(reads(), 2));
    await page.waitFor(() =>
      assert.equal(
        (page.view.getByLabelText("Formation name") as HTMLInputElement).value,
        "Matchday formation",
      ),
    );
  } finally {
    page.close();
  }
});

test("the match chat closes the lineup page and names who wrote each message", async () => {
  const message = (id: string, displayName: string, isMine: boolean) => ({
    id,
    body: `hello from ${displayName}`,
    createdAt: "2030-01-01T10:00:00.000Z",
    isMine,
    user: { presentation: { displayName, username: displayName, photoUrl: null } },
  });
  const page = await mountBuilder([], {
    chat: [message("m1", "Bilel", false), message("m2", "Ana", true)],
  });
  try {
    await page.waitFor(() => page.view.getByText("hello from Bilel"));
    const chat = page.view.container.querySelector("#match-chat");
    assert.ok(chat && !chat.nextElementSibling, "the chat is the last section of the page");
    const rows = [...chat.querySelectorAll("li")];
    assert.deepEqual(
      rows.map((row) => [row.querySelector("strong")?.textContent, row.dataset.mine]),
      [
        ["Bilel", undefined],
        ["Ana", "true"],
      ],
    );
    assert.ok(page.view.getByRole("button", { name: "Send" }));
  } finally {
    page.close();
  }
});

test("a viewer the chat refuses keeps the lineup, without a composer", async () => {
  const page = await mountBuilder([]);
  try {
    await page.waitFor(() => page.view.getAllByText("Ana Saleh"));
    await page.waitFor(() => assert.ok(page.calls.includes("/api/v1/events/e1/chat")));
    assert.equal(page.view.queryByRole("button", { name: "Send" }), null);
    assert.equal(page.view.container.querySelector(".play-chat .error"), null);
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
