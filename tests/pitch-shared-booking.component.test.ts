import assert from "node:assert/strict";
import test from "node:test";

async function installDom() {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of keys)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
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

const shared = {
  state: "CONFIRMED",
  canJoin: true,
  startsAt: "2030-03-04T09:00:00.000Z",
  endsAt: "2030-03-04T10:00:00.000Z",
  timeZone: "Africa/Tunis",
  placeId: "place-1",
  placeName: "North Pitch",
  city: "Tunis",
  fieldName: "Field 1",
  format: "FIVE_V_FIVE",
  playEventId: null,
};

async function render(status: number, body: unknown) {
  const environment = await installDom();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  const testing = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchSharedBookingPage } =
    await import("../packages/frontend/src/pitch/PitchSharedBookingPage.tsx");
  const React = environment.React;
  const view = testing.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PitchSharedBookingPage, { token: "tok" }),
      ),
    ),
  );
  return {
    view,
    waitFor: testing.waitFor,
    done() {
      testing.cleanup();
      globalThis.fetch = originalFetch;
      environment.restore();
    },
  };
}

test("a shared booking shows the plain summary and live state without any private detail", async () => {
  const page = await render(200, shared);
  try {
    await page.waitFor(() => assert.ok(page.view.getByText(/We booked North Pitch · Field 1/)));
    assert.ok(page.view.getByText("Confirmed"));
    assert.equal(
      page.view.getByRole("link", { name: "View the venue" }).getAttribute("href"),
      "/pitch/place-1",
    );
    assert.doesNotMatch(page.view.container.textContent ?? "", /\+216|TND|paid|phone/i);
  } finally {
    page.done();
  }
});

test("a shared booking with an open game offers Join the game and none without one", async () => {
  const open = await render(200, { ...shared, playEventId: "game-1" });
  try {
    await open.waitFor(() =>
      assert.equal(
        open.view.getByRole("link", { name: "Join the game" }).getAttribute("href"),
        "/events/game-1",
      ),
    );
  } finally {
    open.done();
  }
  const none = await render(200, shared);
  try {
    await none.waitFor(() => assert.ok(none.view.getByText("Confirmed")));
    assert.equal(none.view.queryByRole("link", { name: "Join the game" }), null);
  } finally {
    none.done();
  }
});

test("a revoked or unknown share link explains itself instead of showing a booking", async () => {
  const page = await render(404, { error: { code: "PITCH_SHARE_NOT_FOUND", message: "nope" } });
  try {
    await page.waitFor(() =>
      assert.ok(page.view.getByText("This booking link is no longer available")),
    );
    assert.equal(page.view.queryByText(/We booked/), null);
  } finally {
    page.done();
  }
});

test("a cancelled shared booking says so and offers no confirmation", async () => {
  const page = await render(200, { ...shared, state: "CANCELLED", canJoin: false });
  try {
    await page.waitFor(() => assert.ok(page.view.getByText("This booking was cancelled.")));
  } finally {
    page.done();
  }
});
