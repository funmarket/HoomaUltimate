import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

// Use the same CSS import handling as the existing Place location component test.
registerHooks({
  resolve(specifier, context, next) {
    const source =
      specifier === "maplibre-gl"
        ? "export class Map { constructor(){ throw new Error('No WebGL'); } } export class Marker {} export class NavigationControl {} export function setWorkerUrl(){}"
        : specifier.includes("?worker&url")
          ? "export default '/worker.js'"
          : specifier.endsWith(".css")
            ? "export default {}"
            : null;
    return source
      ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true }
      : next(specifier, context);
  },
});

type SuggestionResponse = {
  readonly outcome: "CREATED" | "EXISTING";
  readonly place: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly address: string;
    readonly city: string | null;
    readonly countryCode?: string | null;
    readonly houma: string | null;
    readonly latitude: number | null;
    readonly longitude: number | null;
    readonly phone: string | null;
    readonly websiteUrl: string | null;
    readonly imageUrl: string | null;
    readonly images: readonly [];
    readonly description: string | null;
    readonly category: string | null;
    readonly email: string | null;
    readonly menuItems: readonly [];
    readonly submissionOrigin: "OWNER" | "FANHUB" | null;
    readonly hasApprovedPitch?: boolean;
  };
  readonly status: "APPROVED" | "PENDING";
  readonly matchedBy: "NAME_ADDRESS" | null;
  readonly archivedAt: string | null;
};

function existingPlace(): SuggestionResponse["place"] {
  return {
    id: "place-1",
    slug: "football-ground",
    name: "Football Ground",
    address: "1 Stadium Road",
    city: "Tunis",
    countryCode: "TN",
    houma: "El Menzah",
    latitude: null,
    longitude: null,
    phone: null,
    websiteUrl: null,
    imageUrl: null,
    images: [],
    description: null,
    category: "Football pitch",
    email: null,
    menuItems: [],
    submissionOrigin: "FANHUB",
  };
}

async function renderPitchAddPage(
  response: SuggestionResponse,
  options: { readonly failFirstPhotoUpload?: boolean } = {},
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/new",
  });
  const keys = [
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
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  const calls: Array<{ path: string; method: string; body: unknown }> = [];
  let photoUploads = 0;

  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({
      path: `${url.pathname}${url.search}`,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    });
    if (url.pathname === "/api/public/v1/places") return Response.json([]);
    if (url.pathname === "/api/v1/geolocation/search") {
      return Response.json([
        {
          label: "Paris sports venue",
          latitude: 48.85,
          longitude: 2.35,
          external: {
            provider: "openstreetmap",
            names: {},
            address: { locality: "Paris", countryCode: "FR", neighborhood: "Bercy" },
          },
        },
      ]);
    }
    if (url.pathname === "/api/v1/pitch/suggestions") {
      return new Response(JSON.stringify(response), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.pathname.endsWith("/images/upload")) {
      photoUploads += 1;
      if (options.failFirstPhotoUpload && photoUploads === 1) {
        return new Response(JSON.stringify({ error: "temporary" }), {
          status: 503,
        });
      }
      return new Response(
        JSON.stringify({
          id: "image-1",
          placeId: "place-1",
          imageUrl: "https://media.example.test/place-1/image-1",
          sortOrder: 0,
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      );
    }
    if (url.pathname.endsWith("/images/order")) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({}), {
      status: 404,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const React = await import("react");
    const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { MemoryRouter } = await import("react-router-dom");
    const { PitchAddPage } = await import("../packages/frontend/src/pitch/PitchAddPage.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(MemoryRouter, null, React.createElement(PitchAddPage)),
      ),
    );
    return {
      view,
      calls,
      fireEvent,
      waitFor,
      file: (name: string) =>
        new (dom.window as unknown as { File: typeof File }).File(["pitch"], name, {
          type: "image/jpeg",
        }),
      close: () => {
        cleanup();
        globalThis.fetch = originalFetch;
        for (const [key, descriptor] of previous) {
          if (descriptor) Object.defineProperty(globalThis, key, descriptor);
          else Reflect.deleteProperty(globalThis, key);
        }
        if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
        else Reflect.deleteProperty(globalThis, "React");
        dom.window.close();
      },
    };
  } catch (error) {
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
    throw error;
  }
}

async function fillAndSubmit(
  page: Awaited<ReturnType<typeof renderPitchAddPage>>,
  options: {
    readonly origin?: "OWNER" | "FANHUB";
    readonly countryCode?: string;
    readonly city?: string;
    readonly addPhoto?: boolean;
    readonly phone?: string;
    readonly chooseGeocodedVenue?: boolean;
  } = {},
) {
  await page.waitFor(() =>
    assert.ok(page.view.getByRole("heading", { name: "Who is adding this pitch?" })),
  );
  const next = async () => {
    await page.waitFor(() =>
      assert.equal(
        (page.view.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled,
        false,
      ),
    );
    page.fireEvent.click(page.view.getByRole("button", { name: "Next" }));
  };
  if (options.origin === "FANHUB") {
    page.fireEvent.click(page.view.getByRole("button", { name: /FanHub/ }));
  }
  await next();
  await page.waitFor(() => assert.ok(page.view.container.querySelector(".osm-address__sheet")));
  assert.equal(page.view.container.querySelector(".hooma-form__section"), null);
  page.fireEvent.change(page.view.getByLabelText("Pitch name"), {
    target: { value: "Football Ground" },
  });
  const address = page.view.getByLabelText("Street address") as HTMLInputElement;
  if (options.chooseGeocodedVenue) {
    page.fireEvent.change(address, { target: { value: "Paris sports" } });
    page.fireEvent.keyDown(address, { key: "Enter" });
    const match = await page.view.findByRole("button", { name: "Paris sports venue" });
    page.fireEvent.click(match);
    assert.equal(address.value, "Paris sports venue");
    assert.equal((page.view.getByLabelText("City") as HTMLInputElement).value, "Paris");
    assert.equal((page.view.getByLabelText("Country") as HTMLSelectElement).value, "FR");
    assert.equal((page.view.getByLabelText("Houma") as HTMLInputElement).value, "Bercy");
  } else {
    page.fireEvent.change(address, { target: { value: "1 Stadium Road" } });
  }
  if (options.countryCode) {
    page.fireEvent.change(page.view.getByRole("combobox", { name: "Country" }), {
      target: { value: options.countryCode },
    });
  }
  if (options.city) {
    page.fireEvent.change(page.view.getByLabelText("City"), {
      target: { value: options.city },
    });
  }
  await next();
  page.fireEvent.click(page.view.getByRole("button", { name: "Outdoor" }));
  page.fireEvent.click(page.view.getByRole("button", { name: "Artificial turf" }));
  page.fireEvent.click(page.view.getByRole("button", { name: "5 v 5" }));
  page.fireEvent.click(page.view.getByRole("button", { name: "Sauna" }));
  page.fireEvent.click(page.view.getByRole("button", { name: "Shopping mall" }));
  await next();
  if (options.addPhoto) {
    const input = page.view.getByLabelText("Photos") as HTMLInputElement;
    page.fireEvent.change(input, {
      target: { files: [page.file("pitch.jpg")] },
    });
  }
  await next();
  if (options.origin !== "FANHUB") {
    assert.ok(page.view.getByText(/review this Pitch and its ownership claim separately/));
  }
  page.fireEvent.change(page.view.getByLabelText(/Phone/), {
    target: { value: options.phone ?? "+216 71 123 456" },
  });
  page.fireEvent.click(page.view.getByRole("button", { name: "Submit Pitch" }));
}

test("Pitch Add reuses five guided steps and submits typed details through the Pitch API", async () => {
  const page = await renderPitchAddPage({
    outcome: "EXISTING",
    place: { ...existingPlace(), hasApprovedPitch: true },
    status: "APPROVED",
    matchedBy: "NAME_ADDRESS",
    archivedAt: null,
  });
  try {
    await fillAndSubmit(page, { chooseGeocodedVenue: true });
    await page.waitFor(() => assert.ok(page.view.getByRole("link", { name: "Claim this Place" })));
    const post = page.calls.find((call) => call.path === "/api/v1/pitch/suggestions");
    assert.ok(post);
    const body = post.body as {
      place: {
        submissionOrigin: string;
        city: string;
        countryCode: string;
        houma: string;
        latitude: number;
        longitude: number;
      };
      listingDetails: unknown;
    };
    assert.equal(body.place.submissionOrigin, "OWNER");
    assert.deepEqual(
      [
        body.place.city,
        body.place.countryCode,
        body.place.houma,
        body.place.latitude,
        body.place.longitude,
      ],
      ["Paris", "FR", "Bercy", 48.85, 2.35],
    );
    assert.deepEqual(body.listingDetails, {
      environment: "OUTDOOR",
      surfaceType: "ARTIFICIAL_TURF",
      formats: ["FIVE_V_FIVE"],
      facilities: ["SAUNA", "SHOPPING_MALL"],
    });
    assert.equal("pitch" in (post.body as object), false, "no venue-wide rate is submitted");
    assert.equal(page.view.queryByLabelText("Hourly rental price *"), null);
    assert.equal(
      page.view.getByRole("link", { name: "Claim this Place" }).getAttribute("href"),
      "/pitch/place-1?claim=1",
    );
    assert.equal(
      page.view
        .getByRole("link", {
          name: "Continue Pitch setup after ownership is verified",
        })
        .getAttribute("href"),
      "/pitch/manage?placeId=place-1",
    );
  } finally {
    page.close();
  }
});

test("FanHub duplicate without an approved Pitch retains the existing Place link and no owner actions", async () => {
  const page = await renderPitchAddPage({
    outcome: "EXISTING",
    place: existingPlace(),
    status: "APPROVED",
    matchedBy: "NAME_ADDRESS",
    archivedAt: null,
  });
  try {
    await fillAndSubmit(page, { origin: "FANHUB" });
    await page.waitFor(() =>
      assert.ok(page.view.getByRole("heading", { name: "No duplicate created" })),
    );
    assert.equal(
      page.view.getByRole("link", { name: "View existing Place" }).getAttribute("href"),
      "/places/place-1",
    );
    assert.equal(page.view.queryByRole("link", { name: "Claim this Place" }), null);
    assert.equal(
      page.view.queryByRole("link", {
        name: "Continue Pitch setup after ownership is verified",
      }),
      null,
    );
    const post = page.calls.find((call) => call.path === "/api/v1/pitch/suggestions");
    assert.equal(
      (post?.body as { place: { submissionOrigin: string } }).place.submissionOrigin,
      "FANHUB",
    );
  } finally {
    page.close();
  }
});

async function withDeviceZone<T>(zone: string, run: () => Promise<T>): Promise<T> {
  const original = Intl.DateTimeFormat.prototype.resolvedOptions;
  Intl.DateTimeFormat.prototype.resolvedOptions = function () {
    return { ...original.call(this), timeZone: zone };
  };
  try {
    return await run();
  } finally {
    Intl.DateTimeFormat.prototype.resolvedOptions = original;
  }
}

const createdResponse: SuggestionResponse = {
  outcome: "CREATED",
  place: existingPlace(),
  status: "PENDING",
  matchedBy: null,
  archivedAt: null,
};

async function submitAndGetPost(zone: string, origin: "OWNER" | "FANHUB", countryCode = "XK") {
  return withDeviceZone(zone, async () => {
    const page = await renderPitchAddPage(createdResponse);
    try {
      await fillAndSubmit(page, { origin, countryCode, city: "Prizren" });
      await page.waitFor(() =>
        assert.ok(page.calls.some((call) => call.path === "/api/v1/pitch/suggestions")),
      );
      return page.calls.find((call) => call.path === "/api/v1/pitch/suggestions")?.body as object;
    } finally {
      page.close();
    }
  });
}

test("owner and FanHub use manually confirmed venue geography, not device zone", async () => {
  for (const [zone, origin] of [
    ["Africa/Tunis", "OWNER"],
    ["UTC", "FANHUB"],
  ] as const) {
    const body = await submitAndGetPost(zone, origin);
    assert.deepEqual(
      Object.fromEntries(
        Object.entries((body as { place: object }).place).filter(
          ([key]) => key === "city" || key === "countryCode",
        ),
      ),
      { city: "Prizren", countryCode: "XK" },
    );
  }
});

test("owner registration uses the selected country and venue time zone", async () => {
  const body = await submitAndGetPost("Africa/Tunis", "OWNER", "TN");
  assert.deepEqual((body as { venueLocation: unknown }).venueLocation, {
    countryCode: "TN",
    timezone: "Africa/Tunis",
  });
});

test("failed photo upload leaves the submitted Place in place and retries only its photo", async () => {
  const page = await renderPitchAddPage(createdResponse, {
    failFirstPhotoUpload: true,
  });
  try {
    await fillAndSubmit(page, { addPhoto: true });
    await page.waitFor(() =>
      assert.ok(page.view.getByText("Pitch submitted. Some photos could not upload yet.")),
    );
    assert.equal(page.calls.filter((call) => call.path === "/api/v1/pitch/suggestions").length, 1);
    page.fireEvent.click(page.view.getByRole("button", { name: "Retry photo uploads" }));
    await page.waitFor(() => assert.ok(page.view.getByText("Photos uploaded.")));
    assert.equal(page.view.queryByRole("button", { name: "Retry photo uploads" }), null);
    assert.equal(page.calls.filter((call) => call.path === "/api/v1/pitch/suggestions").length, 1);
    assert.equal(page.calls.filter((call) => call.path.endsWith("/images/upload")).length, 2);
    assert.equal(page.calls.filter((call) => call.path.endsWith("/images/order")).length, 1);
  } finally {
    page.close();
  }
});

test("Fan Pitch accepts a file and uploads it only after creating the pending Place", async () => {
  const page = await renderPitchAddPage(createdResponse);
  try {
    await fillAndSubmit(page, { origin: "FANHUB", addPhoto: true });
    await page.waitFor(() => assert.ok(page.view.getByText("Photos uploaded.")));
    const post = page.calls.find((call) => call.path === "/api/v1/pitch/suggestions");
    assert.equal(
      (post?.body as { place: { phone: string; submissionOrigin: string } }).place.phone,
      "+216 71 123 456",
    );
    assert.equal(
      (post?.body as { place: { submissionOrigin: string } }).place.submissionOrigin,
      "FANHUB",
    );
    assert.equal(page.calls.filter((call) => call.path.endsWith("/images/upload")).length, 1);
    assert.equal(page.calls.filter((call) => call.path.endsWith("/images/order")).length, 1);
  } finally {
    page.close();
  }
});
test("Fan duplicate never uploads photos to the existing Place", async () => {
  const page = await renderPitchAddPage({ ...createdResponse, outcome: "EXISTING" });
  try {
    await fillAndSubmit(page, { origin: "FANHUB", addPhoto: true });
    await page.waitFor(() =>
      assert.ok(page.view.getByRole("heading", { name: "No duplicate created" })),
    );
    assert.equal(page.calls.filter((call) => call.path.endsWith("/images/upload")).length, 0);
  } finally {
    page.close();
  }
});
