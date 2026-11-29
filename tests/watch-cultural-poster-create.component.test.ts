import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("a failed cultural poster upload retries against the created Event without duplicating it", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/events/new?type=WATCH&kind=CULTURAL",
  });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    FormData: dom.window.FormData,
    File: dom.window.File,
  })) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }

  const calls: { method: string; path: string; body: BodyInit | null | undefined }[] = [];
  let uploadAttempts = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push({ method, path: url.pathname, body: init?.body });
    if (url.pathname === "/api/v1/me") {
      return json({
        id: "creator-1",
        presentation: {
          username: "cultural_owner",
          displayName: "Cultural Owner",
          photoUrl: null,
          bio: null,
        },
        transports: ["web"],
        platformRoles: [],
        managerCapabilities: [],
        communities: [],
        athletesCommunities: [],
        teams: [],
        moderation: {
          yellowCardCount: 0,
          isBanned: false,
          banExpiresAt: null,
          isReadOnly: false,
          readOnlyExpiresAt: null,
          isDisabled: false,
        },
      });
    }
    if (url.pathname === "/api/public/v1/places") {
      return json([
        {
          id: "place-1",
          slug: "culture-house",
          name: "Culture House",
          address: "1 Art Street",
          city: "Tunis",
          houma: "Medina",
          latitude: null,
          longitude: null,
          phone: null,
          email: null,
          websiteUrl: null,
          imageUrl: null,
          images: [],
          category: "CULTURAL",
          description: null,
          menuItems: [],
          submissionOrigin: null,
        },
      ]);
    }
    if (url.pathname === "/api/v1/events" && method === "POST") {
      return json({ id: "event-9" }, 201);
    }
    if (url.pathname === "/api/v1/events/event-9/cultural-poster" && method === "PUT") {
      uploadAttempts += 1;
      if (uploadAttempts === 1) {
        return json(
          { error: { code: "WATCH_CULTURAL_POSTER_UPLOAD_FAILED", message: "Upload failed" } },
          503,
        );
      }
      return json({
        mediaId: "media-9",
        imageUrl: "/api/public/v1/events/event-9/cultural-poster/media-9",
      });
    }
    return json({ error: { code: "NOT_FOUND", message: `${method} ${url.pathname}` } }, 404);
  }) as typeof fetch;

  const React = await import("react");
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { CreateEventPage, HoomaFrontendProvider } = await import("@hooma/frontend");
  const view = render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/events/new?type=WATCH&kind=CULTURAL"] },
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(CreateEventPage),
      ),
    ),
  );

  try {
    await waitFor(() => assert.ok(view.getByLabelText("Place *")));
    fireEvent.change(view.getByLabelText("Place *"), { target: { value: "place-1" } });
    fireEvent.change(view.getByLabelText("Event title *"), {
      target: { value: "Medina Arts Night" },
    });
    fireEvent.change(view.getByLabelText("Starts *"), {
      target: { value: "2026-12-12T20:00" },
    });
    const poster = new dom.window.File([Uint8Array.of(1, 2, 3)], "poster.png", {
      type: "image/png",
    });
    fireEvent.change(view.getByLabelText("Upload poster"), {
      target: { files: [poster] },
    });
    fireEvent.submit(view.getByRole("button", { name: "Publish Watch Event" }));

    await waitFor(() =>
      assert.ok(view.getByText(/event was created, but its selected media could not be uploaded/i)),
    );
    fireEvent.click(view.getByRole("button", { name: "Retry media" }));
    await waitFor(() => assert.equal(uploadAttempts, 2));
    assert.equal(
      calls.filter((call) => call.method === "POST" && call.path === "/api/v1/events").length,
      1,
    );
    assert.deepEqual(
      calls.filter((call) => call.method === "PUT").map((call) => call.path),
      ["/api/v1/events/event-9/cultural-poster", "/api/v1/events/event-9/cultural-poster"],
    );
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
