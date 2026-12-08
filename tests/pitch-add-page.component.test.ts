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
  page.fireEvent.change(page.view.getByLabelText("Hourly rental price *"), {
    target: { value: "50" },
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
    assert.deepEqual(
      (post.body as { pitch: { hourlyRateMinor: number; currency: string } }).pitch,
      {
        hourlyRateMinor: 50_000,
        currency: "TND",
      },
    );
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

test("an owner registration carries the device-detected venue zone, shown for confirmation", async () => {
  await withDeviceZone("Africa/Tunis", async () => {
    const page = await renderPitchAddPage(createdResponse);
    try {
      assert.ok(page.view.getByText("Africa/Tunis"));
      await fillAndSubmit(page);
      await page.waitFor(() =>
        assert.ok(page.calls.some((call) => call.path === "/api/v1/pitch/suggestions")),
      );
      const post = page.calls.find((call) => call.path === "/api/v1/pitch/suggestions");
      assert.deepEqual((post?.body as { venueLocation: unknown }).venueLocation, {
        countryCode: "TN",
        timezone: "Africa/Tunis",
      });
    } finally {
      page.close();
    }
  });
});

test("the detected venue zone is editable, and a cleared zone is not sent", async () => {
  await withDeviceZone("Africa/Tunis", async () => {
    const page = await renderPitchAddPage(createdResponse);
    try {
      page.fireEvent.click(page.view.getByRole("button", { name: "Change" }));
      page.fireEvent.change(page.view.getByLabelText("Country code"), { target: { value: "" } });
      page.fireEvent.change(page.view.getByLabelText("IANA time zone"), { target: { value: "" } });
      await fillAndSubmit(page);
      await page.waitFor(() =>
        assert.ok(page.calls.some((call) => call.path === "/api/v1/pitch/suggestions")),
      );
      const post = page.calls.find((call) => call.path === "/api/v1/pitch/suggestions");
      assert.equal("venueLocation" in (post?.body as object), false);
    } finally {
      page.close();
    }
  });
});

test("a UTC device, an unreliable zone or a FanHub submission sends no venue zone", async () => {
  for (const zone of ["UTC", "Mars/Olympus"]) {
    await withDeviceZone(zone, async () => {
      const page = await renderPitchAddPage(createdResponse);
      try {
        await fillAndSubmit(page);
        await page.waitFor(() =>
          assert.ok(page.calls.some((call) => call.path === "/api/v1/pitch/suggestions")),
        );
        const post = page.calls.find((call) => call.path === "/api/v1/pitch/suggestions");
        assert.equal("venueLocation" in (post?.body as object), false);
      } finally {
        page.close();
      }
    });
  }
  await withDeviceZone("Africa/Tunis", async () => {
    const page = await renderPitchAddPage(createdResponse);
    try {
      page.fireEvent.click(page.view.getByRole("tab", { name: "FanHub" }));
      await fillAndSubmit(page);
      await page.waitFor(() =>
        assert.ok(page.calls.some((call) => call.path === "/api/v1/pitch/suggestions")),
      );
      const post = page.calls.find((call) => call.path === "/api/v1/pitch/suggestions");
      assert.equal("venueLocation" in (post?.body as object), false);
    } finally {
      page.close();
    }
  });
});

test("the registration zone is one value: labelled by origin, kept across Owner/FanHub switches, and what is shown is what is sent", async () => {
  await withDeviceZone("Africa/Tunis", async () => {
    const page = await renderPitchAddPage(createdResponse);
    try {
      assert.ok(page.view.getByText(/detected from this device/));
      page.fireEvent.click(page.view.getByRole("button", { name: "Change" }));
      page.fireEvent.change(page.view.getByLabelText("Country code"), { target: { value: "fr" } });
      page.fireEvent.change(page.view.getByLabelText("IANA time zone"), {
        target: { value: "Europe/Paris" },
      });
      assert.ok(page.view.getByText(/set by you/));
      assert.equal(page.view.queryByText(/detected from this device\. Bookings/), null);

      // Switching source and back must not reset or fork the value.
      page.fireEvent.click(page.view.getByRole("tab", { name: "FanHub" }));
      assert.equal(page.view.queryByLabelText("IANA time zone"), null);
      page.fireEvent.click(page.view.getByRole("tab", { name: "By Owner" }));
      assert.equal(
        (page.view.getByLabelText("IANA time zone") as HTMLInputElement).value,
        "Europe/Paris",
      );
      assert.ok(page.view.getByText(/set by you/));

      await fillAndSubmit(page);
      await page.waitFor(() =>
        assert.ok(page.calls.some((call) => call.path === "/api/v1/pitch/suggestions")),
      );
      const post = page.calls.find((call) => call.path === "/api/v1/pitch/suggestions");
      assert.deepEqual((post?.body as { venueLocation: unknown }).venueLocation, {
        countryCode: "FR",
        timezone: "Europe/Paris",
      });
    } finally {
      page.close();
    }
  });
});

test("an invalid zone correction blocks the submission instead of dropping or altering the zone", async () => {
  await withDeviceZone("Africa/Tunis", async () => {
    const page = await renderPitchAddPage(createdResponse);
    try {
      page.fireEvent.click(page.view.getByRole("button", { name: "Change" }));
      page.fireEvent.change(page.view.getByLabelText("IANA time zone"), {
        target: { value: "Mars/Olympus" },
      });
      assert.ok(page.view.getByRole("alert"));
      await fillAndSubmit(page);
      assert.ok(page.view.getByText(/Enter a valid venue country code/));
      assert.equal(
        page.calls.some((call) => call.path === "/api/v1/pitch/suggestions"),
        false,
      );
      // Restoring the detected value makes the registration submittable again.
      page.fireEvent.click(page.view.getByRole("button", { name: /Use Africa\/Tunis detected/ }));
      assert.ok(page.view.getByText(/detected from this device/));
    } finally {
      page.close();
    }
  });
});
