import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("an old management response cannot unlock controls for a different venue", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=previous",
  });
  const keys = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "React",
  ];
  const old = keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const originalFetch = globalThis.fetch;
  const pending = new Map<string, (response: Response) => void>();
  let cleanup: (() => void) | undefined;
  try {
    const React = await import("react");
    for (const key of keys) {
      Object.defineProperty(globalThis, key, {
        configurable: true,
        value: key === "React" ? React : (dom.window as unknown as Record<string, unknown>)[key],
      });
    }
    globalThis.fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("/manage")) {
        return new Promise((resolve) => pending.set(path.split("/").at(-2)!, resolve));
      }
      return Response.json([]);
    };
    const { act, render, waitFor, cleanup: unmount } = await import("@testing-library/react");
    cleanup = unmount;
    const { BrowserRouter, useNavigate } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchManagePage } = await import("../packages/frontend/src/pitch/PitchManagePage.tsx");
    let navigate: ReturnType<typeof useNavigate>;
    function Screen() {
      navigate = useNavigate();
      return React.createElement(PitchManagePage);
    }
    const view = render(
      React.createElement(
        BrowserRouter,
        null,
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(Screen),
        ),
      ),
    );
    await waitFor(() => assert.ok(pending.has("previous")));
    await act(async () => navigate("/pitch/manage?placeId=current"));
    await waitFor(() => assert.ok(pending.has("current")));
    await act(async () =>
      pending.get("current")!(
        Response.json({ error: { message: "Not a verified owner" } }, { status: 403 }),
      ),
    );
    await view.findByText("Not a verified owner");
    await act(async () =>
      pending.get("previous")!(
        Response.json({
          place: {
            id: "previous",
            name: "The old venue",
            countryCode: "TN",
            timezone: "Africa/Tunis",
            images: [],
          },
          verifiedOwnership: true,
          approvedPitch: { id: "pitch-old", summary: "", hourlyRateMinor: 40000, currency: "TND" },
          pendingApplication: null,
          latestRejectedApplication: null,
        }),
      ),
    );
    assert.equal(view.queryByText("The old venue"), null);
    assert.equal(view.queryByRole("region", { name: "Set up your bookings" }), null);
    assert.ok(view.getByText("Not a verified owner"));
  } finally {
    cleanup?.();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
