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

test("a failed Match logo upload retries without duplicating the created Event", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/events/new?type=WATCH&kind=MATCH",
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
          username: "match_owner",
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
          slug: "match-house",
          name: "Match House",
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
    if (url.pathname === "/api/v1/events/event-9/match-logo/teamOne" && method === "PUT") {
      uploadAttempts += 1;
      if (uploadAttempts === 1) {
        return json(
          { error: { code: "WATCH_MATCH_LOGO_UPLOAD_FAILED", message: "Upload failed" } },
          503,
        );
      }
      return json({
        mediaId: "media-9",
        imageUrl: "/api/public/v1/events/event-9/match-logo/teamOne/media-9",
      });
    }
    if (url.pathname === "/api/v1/events/event-9/match-logo/teamTwo" && method === "PUT") {
      return json({
        mediaId: "media-10",
        imageUrl: "/api/public/v1/events/event-9/match-logo/teamTwo/media-10",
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
      { initialEntries: ["/events/new?type=WATCH&kind=MATCH"] },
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
    fireEvent.change(view.getByLabelText("Team 1 *"), { target: { value: "Tunis FC" } });
    fireEvent.change(view.getByLabelText("Team 2 *"), { target: { value: "Sfax SC" } });
    fireEvent.change(view.getByLabelText("Starts *"), {
      target: { value: "2026-12-12T20:00" },
    });
    const teamOneLogo = new dom.window.File([Uint8Array.of(1, 2, 3)], "team-one.png", {
      type: "image/png",
    });
    const teamTwoLogo = new dom.window.File([Uint8Array.of(4, 5, 6)], "team-two.png", {
      type: "image/png",
    });
    fireEvent.change(view.getByLabelText("Upload Team 1 logo"), {
      target: { files: [teamOneLogo] },
    });
    fireEvent.change(view.getByLabelText("Upload Team 2 logo"), {
      target: { files: [teamTwoLogo] },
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
      [
        "/api/v1/events/event-9/match-logo/teamOne",
        "/api/v1/events/event-9/match-logo/teamOne",
        "/api/v1/events/event-9/match-logo/teamTwo",
      ],
    );
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
