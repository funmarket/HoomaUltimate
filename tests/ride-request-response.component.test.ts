import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const at = "2026-12-01T10:00:00.000Z";
const response = (status: string) => ({
  id: "response-1",
  rideRequestId: "request-1",
  status,
  createdAt: at,
  respondedAt: null,
});

async function setup() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const testing = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { RideRequestResponsePanel, RideMineResponseCard } =
    await import("../packages/frontend/src/rides/RideRequestResponses");
  const wrap = (child: unknown) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      child as never,
    );
  return { React, wrap, RideRequestResponsePanel, RideMineResponseCard, ...testing };
}

test("a driver offers a lift and reads the saved pending response back", async () => {
  const t = await setup();
  const calls: string[] = [];
  let saved = false;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url.replace("http://api.test/api/v1/rides", "")}`);
    if (init?.method === "POST") {
      saved = true;
      return json(response("OFFERED"), 201);
    }
    return json(
      saved
        ? { response: response("OFFERED"), canRespond: false }
        : { response: null, canRespond: true },
    );
  };
  try {
    const view = t.render(
      t.wrap(
        t.React.createElement(t.RideRequestResponsePanel, {
          requestId: "request-1",
          owner: false,
          canDecide: false,
          refreshToken: 0,
          onChanged: () => undefined,
        }),
      ),
    );
    t.fireEvent.click(await view.findByText("Offer a lift"));
    await view.findByText("Pending");
    assert.ok(calls.includes("POST /requests/request-1/responses"));
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("the Request owner accepts a responding driver through the existing Request owner endpoint", async () => {
  const t = await setup();
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (init?.method === "POST") {
      calls.push(url.replace("http://api.test/api/v1/rides", ""));
      return json(response("ACCEPTED"));
    }
    return json({
      items: [
        {
          ...response("OFFERED"),
          driver: { displayName: "Sami", username: "sami", photoUrl: null },
        },
      ],
    });
  };
  try {
    const view = t.render(
      t.wrap(
        t.React.createElement(t.RideRequestResponsePanel, {
          requestId: "request-1",
          owner: true,
          canDecide: true,
          refreshToken: 0,
          onChanged: () => undefined,
        }),
      ),
    );
    await view.findByText("Sami (@sami)");
    t.fireEvent.click(view.getByText("Accept"));
    await t.waitFor(() =>
      assert.deepEqual(calls, ["/requests/request-1/responses/response-1/accept"]),
    );
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("My Rides keeps the response outcome separate from the Request state", async () => {
  const t = await setup();
  const request = (status: string, expiresAt: string) => ({
    id: "request-1",
    context: "MATCHDAY",
    status,
    destination: { type: "CUSTOM", label: "Stadium" },
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: at,
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt,
    createdAt: at,
    updatedAt: at,
  });
  const now = Date.parse("2026-12-02T00:00:00.000Z");
  try {
    const expired = t.render(
      t.React.createElement(t.RideMineResponseCard, {
        response: { ...response("ACCEPTED"), request: request("MATCHED", at) } as never,
        now,
      }),
    );
    assert.ok(expired.getByText(/Accepted · Request expired/));
    assert.equal(expired.container.querySelector("a"), null);
    t.cleanup();
    const open = t.render(
      t.React.createElement(t.RideMineResponseCard, {
        response: {
          ...response("OFFERED"),
          request: request("OPEN", "2026-12-03T00:00:00.000Z"),
        } as never,
        now,
      }),
    );
    assert.ok(open.getByText(/Pending · Request open/));
    assert.ok(open.container.querySelector("a"));
  } finally {
    t.cleanup();
  }
});
