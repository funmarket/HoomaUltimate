import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

type SuggestionResponse = {
  readonly outcome: "CREATED" | "EXISTING";
  readonly place: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly address: string;
    readonly city: string | null;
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

async function renderPitchAddPage(response: SuggestionResponse) {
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
    if (url.pathname === "/api/v1/pitch/suggestions") {
      return new Response(JSON.stringify(response), {
        status: 201,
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
    const { PitchAddPage } = await import("../packages/frontend/src/pitch/PitchAddPage.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchAddPage),
      ),
    );
    return {
      view,
      calls,
      fireEvent,
      waitFor,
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

async function fillAndSubmit(page: Awaited<ReturnType<typeof renderPitchAddPage>>) {
  page.fireEvent.change(page.view.getByLabelText("Place name *"), {
    target: { value: "Football Ground" },
  });
  page.fireEvent.change(page.view.getByLabelText("Address *"), {
    target: { value: "1 Stadium Road" },
  });
  const form = page.view.getByRole("button", { name: "Add Pitch" }).closest("form");
  assert.ok(form);
  page.fireEvent.submit(form);
}

test("Pitch Add submits through Pitch API and duplicate owner setup uses canonical Place claim", async () => {
  const page = await renderPitchAddPage({
    outcome: "EXISTING",
    place: existingPlace(),
    status: "APPROVED",
    matchedBy: "NAME_ADDRESS",
    archivedAt: null,
  });
  try {
    assert.ok(page.view.getByText("WHO IS ADDING THIS PITCH?"));
    assert.ok(page.view.getByText(/Admin review required/));
    assert.equal(page.view.queryByText("Menu"), null);
    await fillAndSubmit(page);
    await page.waitFor(() => assert.ok(page.view.getByRole("link", { name: "Claim this Place" })));

    const post = page.calls.find((call) => call.path === "/api/v1/pitch/suggestions");
    assert.ok(post);
    assert.deepEqual(
      (post.body as { place: { submissionOrigin: string } }).place.submissionOrigin,
      "OWNER",
    );
    assert.equal("pitch" in (post.body as object), false, "no venue-wide rate is submitted");
    assert.equal(page.view.queryByLabelText("Hourly rental price *"), null);
    assert.equal(
      page.view.getByRole("link", { name: "Claim this Place" }).getAttribute("href"),
      "/places/place-1?claim=1",
    );
    assert.equal(
      page.view
        .getByRole("link", { name: "Continue Pitch setup after ownership is verified" })
        .getAttribute("href"),
      "/pitch/manage?placeId=place-1",
    );
  } finally {
    page.close();
  }
});

test("FanHub duplicate does not expose owner claim or Pitch management actions", async () => {
  const page = await renderPitchAddPage({
    outcome: "EXISTING",
    place: existingPlace(),
    status: "APPROVED",
    matchedBy: "NAME_ADDRESS",
    archivedAt: null,
  });
  try {
    page.fireEvent.click(page.view.getByRole("tab", { name: "FanHub" }));
    await fillAndSubmit(page);
    await page.waitFor(() =>
      assert.ok(page.view.getByRole("heading", { name: "No duplicate created" })),
    );
    assert.equal(page.view.queryByRole("link", { name: "Claim this Place" }), null);
    assert.equal(
      page.view.queryByRole("link", { name: "Continue Pitch setup after ownership is verified" }),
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
      assert.equal(page.view.queryByLabelText(/time zone/i), null);
      page.fireEvent.change(page.view.getByRole("combobox", { name: "Country" }), {
        target: { value: countryCode },
      });
      page.fireEvent.change(page.view.getByLabelText("City"), { target: { value: "Prizren" } });
      if (origin === "FANHUB") page.fireEvent.click(page.view.getByRole("tab", { name: "FanHub" }));
      await fillAndSubmit(page);
      await page.waitFor(() =>
        assert.ok(page.calls.some((call) => call.path === "/api/v1/pitch/suggestions")),
      );
      return page.calls.find((call) => call.path === "/api/v1/pitch/suggestions")?.body as object;
    } finally {
      page.close();
    }
  });
}

test("owner and FanHub submissions use confirmed geography regardless of the device zone", async () => {
  for (const [zone, origin] of [
    ["Africa/Tunis", "OWNER"],
    ["UTC", "FANHUB"],
  ] as const) {
    const body = await submitAndGetPost(zone, origin);
    assert.equal("venueLocation" in body, false);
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

test("owner registration automatically stores the matching device zone without a manual field", async () => {
  const body = await submitAndGetPost("Africa/Tunis", "OWNER", "TN");
  assert.deepEqual((body as { venueLocation: unknown }).venueLocation, {
    countryCode: "TN",
    timezone: "Africa/Tunis",
  });
});
