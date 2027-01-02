import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
    return nextLoad(url, context);
  },
});

test("Pitch listing editor updates metadata without changing the Places-owned media gallery", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/edit?placeId=place-a",
  });
  const globals = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "FormData",
  ];
  const previous = new Map(
    globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  for (const key of globals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const image = { id: "image-a", imageUrl: "https://media.example.test/pitch.webp", sortOrder: 0 };
  const initial = {
    id: "place-a",
    slug: "pitch-a",
    name: "Pitch A",
    address: "1 Field Road",
    city: "Tunis",
    houma: "Centre",
    countryCode: "TN",
    timezone: "Africa/Tunis",
    latitude: null,
    longitude: null,
    phone: null,
    websiteUrl: null,
    imageUrl: image.imageUrl,
    images: [image],
    description: "Before edit",
    category: "SPORTS_VENUE",
    email: null,
    menuItems: [{ id: "menu-a", name: "Tea", price: 2.5, currency: "TND" }],
    submissionOrigin: "FANHUB",
    moderationStatus: "APPROVED",
    archivedAt: null,
  };
  const editor = { place: initial, role: "ORIGINAL_PUBLISHER", summary: "Before summary" };
  const requests: Array<{ pathname: string; method: string; body: unknown }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const record = {
      pathname: url.pathname,
      method: init?.method ?? "GET",
      body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null,
    };
    requests.push(record);
    if (record.pathname === "/api/v1/pitch/place-a/listing-editor") return Response.json(editor);
    if (record.pathname === "/api/v1/places/place-a/pitch-listing")
      return Response.json({ ...initial, ...record.body, images: [image] });
    if (record.pathname === "/api/v1/pitch/place-a/listing-summary")
      return Response.json({ summary: (record.body as { summary: string }).summary });
    if (record.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    return Response.json({ ok: true });
  }) as typeof fetch;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchListingEditPage } =
    await import("../packages/frontend/src/pitch/PitchListingEditPage.tsx");
  const view = render(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchListingEditPage),
      ),
    ),
  );

  try {
    await view.findByRole("heading", { name: "Edit Pitch" });
    assert.equal(
      view.getByRole("link", { name: "Back to Pitch" }).getAttribute("href"),
      "/pitch/place-a",
    );
    assert.equal(view.container.querySelector(".place-photo-editor"), null);
    assert.equal(view.container.querySelector(".place-photo-manager"), null);
    fireEvent.click(view.getByRole("button", { name: /Public listing/ }));
    const description = view.getByLabelText("Description") as HTMLTextAreaElement;
    fireEvent.change(description, { target: { value: "Updated public listing" } });
    await act(async () => {
      fireEvent.click(view.getByRole("button", { name: "Save Pitch listing" }));
      await Promise.resolve();
    });
    await waitFor(() => assert.ok(view.getByText("Pitch listing saved.")));
    fireEvent.click(view.getByRole("button", { name: /^1\s*Pitch overview$/ }));
    const summary = view.getByLabelText("Short public description") as HTMLTextAreaElement;
    fireEvent.change(summary, { target: { value: "Updated pitch overview" } });
    for (const name of ["Outdoor", "Artificial turf", "7 v 7", "Lighting"]) {
      const option = view.getByRole("button", { name });
      fireEvent.click(option);
      assert.equal(option.getAttribute("aria-pressed"), "true");
    }
    await act(async () => {
      fireEvent.click(view.getByRole("button", { name: "Save Pitch overview" }));
      await Promise.resolve();
    });
    await waitFor(() => assert.ok(view.getByText("Pitch overview saved.")));
    assert.equal(
      view.getByRole("button", { name: /Public listing/ }).getAttribute("aria-pressed"),
      "true",
    );
    const written = requests.find((request) => request.pathname.endsWith("/listing-summary"));
    assert.deepEqual((written?.body as { listingDetails?: unknown })?.listingDetails, {
      environment: "OUTDOOR",
      surfaceType: "ARTIFICIAL_TURF",
      formats: ["SEVEN_V_SEVEN"],
      facilities: ["LIGHTING"],
    });
    const update = requests.find((request) => request.method === "PATCH")!;
    assert.equal(
      update.body && typeof update.body === "object" && "description" in update.body,
      true,
    );
    assert.equal(
      update.body && typeof update.body === "object" && "menuItems" in update.body,
      false,
    );
    assert.equal(
      update.body && typeof update.body === "object" && "imageUrls" in update.body,
      false,
    );
    assert.equal(
      update.body && typeof update.body === "object" && "submissionOrigin" in update.body,
      false,
    );
    assert.deepEqual(
      requests.filter((request) => request.pathname.includes("/images/")),
      [],
    );
    assert.equal(
      requests.some(
        (request) =>
          request.pathname === "/api/v1/pitch/place-a/listing-summary" &&
          (request.body as { summary?: string } | null)?.summary === "Updated pitch overview",
      ),
      true,
    );
    assert.equal(
      requests.some((request) => request.pathname.endsWith("/listing-editor")),
      true,
    );
    assert.equal(view.container.textContent?.includes(image.imageUrl), false);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
