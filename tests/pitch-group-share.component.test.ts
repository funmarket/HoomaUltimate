import assert from "node:assert/strict";
import test from "node:test";
import type * as ReactTypes from "react";

async function installDom() {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  return {
    React,
    restore() {
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
      Reflect.deleteProperty(globalThis, "React");
      dom.window.close();
    },
  };
}

async function mount(element: (react: typeof ReactTypes) => unknown) {
  const environment = await installDom();
  const testing = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const React = environment.React;
  const view = testing.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      element(React) as never,
    ),
  );
  return { ...testing, view, environment };
}

const me = {
  id: "u1",
  presentation: { username: "u1", displayName: "U One", photoUrl: null, bio: null },
  transports: ["web"],
  platformRoles: [],
  communities: [{ id: "c1", name: "North HOOMA", slug: "north", role: "MEMBER" }],
  athletesCommunities: [{ id: "a1", name: "Runners", slug: "runners", role: "MEMBER" }],
  teams: [
    {
      id: "t1",
      name: "Eagles",
      slug: "eagles",
      badgeUrl: null,
      isPlayer: true,
      responsibilities: [],
    },
    {
      id: "t2",
      name: "Ghosts",
      slug: "ghosts",
      badgeUrl: null,
      isPlayer: false,
      responsibilities: [],
    },
  ],
};

test("booker toggles sharing with their groups; only real memberships are offered", async () => {
  let targets: Array<{ targetType: string; targetId: string }> = [];
  const methods: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? "GET";
    if (path.endsWith("/share-targets")) {
      methods.push(method);
      if (method === "POST") targets = [...targets, JSON.parse(String(init?.body))];
      if (method === "DELETE") targets = [];
      return new Response(JSON.stringify({ targets }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify(me), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const { PitchGroupSharePanel } =
    await import("../packages/frontend/src/pitch/PitchGroupSharePanel.tsx");
  const { view, fireEvent, waitFor, cleanup, environment } = await mount((React) =>
    React.createElement(PitchGroupSharePanel, { bookingId: "booking-1" }),
  );
  try {
    const community = await view.findByLabelText(/North HOOMA/);
    assert.ok(view.getByLabelText(/Eagles · Team/), "a team the user plays in is offered");
    const squad = view.getByLabelText(/Runners · Squad/);
    assert.equal(view.queryByLabelText(/Ghosts/), null, "a team without membership is not offered");
    fireEvent.click(community);
    await waitFor(() => assert.equal((community as HTMLInputElement).checked, true));
    fireEvent.click(community);
    await waitFor(() => assert.equal((community as HTMLInputElement).checked, false));
    assert.deepEqual(
      methods.filter((m) => m !== "GET"),
      ["POST", "DELETE"],
    );
    fireEvent.click(squad);
    await waitFor(() => assert.equal((squad as HTMLInputElement).checked, true));
    assert.deepEqual(targets, [{ targetType: "ATHLETES", targetId: "a1" }]);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("a group page shows shared reservation cards with the game link, and nothing when empty or refused", async () => {
  const card = {
    cardId: "card-1",
    state: "CONFIRMED",
    canJoin: true,
    startsAt: "2030-03-04T09:00:00.000Z",
    endsAt: "2030-03-04T10:00:00.000Z",
    timeZone: "Africa/Tunis",
    placeId: "place-1",
    placeName: "North Pitch",
    city: "Tunis",
    fieldName: "Field A",
    format: "FIVE_V_FIVE",
    playEventId: "event-1",
    pinned: false,
    sharedBy: { username: "u1", displayName: "U One" },
  };
  const originalFetch = globalThis.fetch;
  let mode: "cards" | "empty" | "refused" = "cards";
  globalThis.fetch = (async () => {
    if (mode === "refused")
      return new Response("{}", { status: 403, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ items: mode === "cards" ? [card] : [], canPin: false }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const { PitchGroupBookingCards } =
    await import("../packages/frontend/src/pitch/PitchGroupBookingCards.tsx");
  const { MemoryRouter } = await import("react-router-dom");
  const render = async () =>
    mount((React) =>
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PitchGroupBookingCards, { targetType: "TEAM", targetId: "t1" }),
      ),
    );
  let mounted = await render();
  try {
    assert.ok(await mounted.view.findByText(/We booked North Pitch · Field A/));
    assert.equal(
      mounted.view.getByRole("link", { name: "Join the game" }).getAttribute("href"),
      "/events/event-1",
    );
    assert.ok(mounted.view.getByText(/shared by U One/));
    mounted.cleanup();
    mounted.environment.restore();
    for (const next of ["empty", "refused"] as const) {
      mode = next;
      mounted = await render();
      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.equal(mounted.view.queryByLabelText("Booked games"), null);
      mounted.cleanup();
      mounted.environment.restore();
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

async function until(condition: () => boolean) {
  for (let attempt = 0; attempt < 60 && !condition(); attempt++)
    await new Promise((resolve) => setTimeout(resolve, 25));
  assert.ok(condition(), "condition was not met in time");
}

test("a team coach can pin and unpin a game card; other readers see no pin control", async () => {
  const card = {
    cardId: "card-1",
    state: "CONFIRMED",
    canJoin: true,
    startsAt: "2030-03-04T09:00:00.000Z",
    endsAt: "2030-03-04T10:00:00.000Z",
    timeZone: "Africa/Tunis",
    placeId: "place-1",
    placeName: "North Pitch",
    city: "Tunis",
    fieldName: "Field A",
    format: "FIVE_V_FIVE",
    playEventId: null,
    pinned: false,
    sharedBy: { username: "u1", displayName: "U One" },
  };
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  let canPin = true;
  let pinned = false;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "PUT" || method === "DELETE") {
      calls.push(`${method} ${new URL(url).pathname}`);
      pinned = method === "PUT";
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ items: [{ ...card, pinned }], canPin }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const { PitchGroupBookingCards } =
    await import("../packages/frontend/src/pitch/PitchGroupBookingCards.tsx");
  const { MemoryRouter } = await import("react-router-dom");
  const render = () =>
    mount((React) =>
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PitchGroupBookingCards, { targetType: "TEAM", targetId: "t1" }),
      ),
    );
  let mounted = await render();
  try {
    mounted.fireEvent.click(await mounted.view.findByRole("button", { name: "Pin to top" }));
    await until(() => mounted.view.queryByText("Pinned") !== null);
    mounted.fireEvent.click(mounted.view.getByRole("button", { name: "Unpin" }));
    await until(() => mounted.view.queryByText("Pinned") === null);
    assert.deepEqual(calls, [
      "PUT /api/v1/pitch/share-targets/team/t1/bookings/card-1/pin",
      "DELETE /api/v1/pitch/share-targets/team/t1/bookings/card-1/pin",
    ]);
    mounted.cleanup();
    mounted.environment.restore();
    canPin = false;
    mounted = await render();
    await mounted.view.findByText(/We booked North Pitch/);
    assert.equal(mounted.view.queryByRole("button", { name: "Pin to top" }), null);
  } finally {
    mounted.cleanup();
    globalThis.fetch = originalFetch;
    mounted.environment.restore();
  }
});

test("an Athletes proposal card lets members answer and the Founder add it to the Calendar", async () => {
  const proposal = (promotedEntryId: string | null, myStatus: string | null) => ({
    counts: { going: myStatus === "GOING" ? 1 : 0, maybe: 0, notGoing: 0 },
    myStatus,
    promotedEntryId,
    canPromote: promotedEntryId === null,
  });
  const base = {
    cardId: "card-9",
    state: "CONFIRMED",
    canJoin: true,
    startsAt: "2030-03-04T09:00:00.000Z",
    endsAt: "2030-03-04T10:00:00.000Z",
    timeZone: "Africa/Tunis",
    placeId: "place-1",
    placeName: "North Pitch",
    city: "Tunis",
    fieldName: "Field A",
    format: "FIVE_V_FIVE",
    playEventId: null,
    pinned: false,
    sharedBy: { username: "u1", displayName: "U One" },
  };
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  let status: string | null = null;
  let promoted: string | null = null;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      calls.push(`${method} ${new URL(url).pathname.split("/bookings/")[1]}`);
      if (method === "PUT") status = (JSON.parse(String(init?.body)) as { status: string }).status;
      else promoted = "entry-1";
      return new Response(method === "POST" ? JSON.stringify({ entryId: "entry-1" }) : null, {
        status: method === "POST" ? 201 : 204,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({ items: [{ ...base, proposal: proposal(promoted, status) }], canPin: false }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  const { PitchGroupBookingCards } =
    await import("../packages/frontend/src/pitch/PitchGroupBookingCards.tsx");
  const { MemoryRouter } = await import("react-router-dom");
  let promotedCalls = 0;
  const mounted = await mount((React) =>
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(PitchGroupBookingCards, {
        targetType: "ATHLETES",
        targetId: "a1",
        onPromoted: () => (promotedCalls += 1),
      }),
    ),
  );
  try {
    mounted.fireEvent.click(await mounted.view.findByRole("button", { name: "Going" }));
    await until(
      () =>
        mounted.view.getByRole("button", { name: "Going" }).getAttribute("aria-pressed") === "true",
    );
    mounted.fireEvent.click(mounted.view.getByRole("button", { name: "Add to Calendar" }));
    await until(() => mounted.view.queryByText(/On the Calendar below/) !== null);
    assert.equal(promotedCalls, 1);
    assert.deepEqual(calls, ["PUT card-9/rsvp", "POST card-9/calendar"]);
    assert.equal(mounted.view.queryByRole("button", { name: "Add to Calendar" }), null);
  } finally {
    mounted.cleanup();
    globalThis.fetch = originalFetch;
    mounted.environment.restore();
  }
});
