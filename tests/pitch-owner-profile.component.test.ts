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

test("Pitch section retries venue reads independently and never reports a failed visibility save as success", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
  })) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { render, cleanup, fireEvent, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { PitchOwnerProfileSection } =
    await import("../apps/web/src/profile/PitchOwnerProfileSection.js");
  const originalFetch = globalThis.fetch;
  let reads = 0;
  let saves = 0;
  globalThis.fetch = async (input, init) => {
    const path = String(input);
    if (path.endsWith("/pitch/owner-profile")) {
      reads++;
      return reads === 1
        ? Response.json({ error: { message: "Pitch read unavailable" } }, { status: 503 })
        : Response.json({
            places: [
              {
                id: "venue-a",
                name: "Arena",
                address: "Tunis",
                phone: null,
                email: null,
                websiteUrl: null,
              },
            ],
            nextCursor: null,
          });
    }
    if (init?.method === "PATCH") {
      saves++;
      assert.deepEqual(JSON.parse(String(init.body)), { showPitchOwnershipOnPublicProfile: true });
      return saves === 1
        ? Response.json({ error: { message: "Visibility save unavailable" } }, { status: 503 })
        : Response.json({ showPitchOwnershipOnPublicProfile: true });
    }
    return Response.json({ showPitchOwnershipOnPublicProfile: false });
  };
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(PitchOwnerProfileSection),
      ),
    );
    const details = view.container.querySelector("details")!;
    details.open = true;
    await view.findByText("Pitch read unavailable");
    const checkbox = await view.findByLabelText(
      "Show verified Pitch ownership on my public profile",
    );
    fireEvent.click(view.getByRole("button", { name: "Retry Pitch details" }));
    await view.findByText("Arena");
    assert.equal(
      view.getByRole("link", { name: "Edit business details" }).getAttribute("href"),
      "/pitch/edit?placeId=venue-a",
    );
    fireEvent.click(checkbox);
    await view.findByText("Visibility save unavailable");
    assert.equal((checkbox as HTMLInputElement).checked, false);
    assert.equal(view.queryByText("Pitch ownership visibility saved."), null);
    await waitFor(() => assert.equal((checkbox as HTMLInputElement).disabled, false));
    fireEvent.click(checkbox);
    await view.findByText("Pitch ownership visibility saved.");
    assert.equal((checkbox as HTMLInputElement).checked, true);
    assert.equal(reads, 2);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
