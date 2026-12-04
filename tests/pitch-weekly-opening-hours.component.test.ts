import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { PitchResourceEditorTarget } from "../packages/frontend/src/pitch/PitchBookingSetup.tsx";
import type {
  PitchResourceCreateInput,
  PitchResourcePricingUpdateInput,
  PitchResourceSummary,
  PitchResourceScheduleEntry,
} from "@hooma/contracts/pitch";

const resource: PitchResourceSummary = {
  id: "field-1",
  placeId: "place-1",
  name: "North field",
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 90,
  baseRateMinor: null,
  currency: null,
  archivedAt: null,
};

async function withOwner(
  run: (context: Awaited<ReturnType<typeof ownerHarness>>) => Promise<void>,
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-1",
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
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value:
        key === "React"
          ? await import("react")
          : (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  try {
    const h = await ownerHarness();
    try {
      await run(h);
    } finally {
      h.cleanup();
    }
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
}

async function ownerHarness() {
  const React = await import("react");
  const { cleanup, fireEvent, render, waitFor, within } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchResourceManager } =
    await import("../packages/frontend/src/pitch/PitchResourceManager.tsx");
  const { PitchManagePage } = await import("../packages/frontend/src/pitch/PitchManagePage.tsx");
  const { BrowserRouter } = await import("react-router-dom");
  const writes: PitchResourceScheduleEntry[][] = [];
  const rateWrites: PitchResourcePricingUpdateInput[] = [];
  let rates: PitchResourcePricingUpdateInput = { baseRateMinor: null, currency: null, rules: [] };
  const reads: string[] = [];
  const fieldWrites: Array<{ method: string; path: string }> = [];
  let additionalField: PitchResourceSummary | null = null;
  let saved: PitchResourceScheduleEntry[] = [];
  let savedSouth: PitchResourceScheduleEntry[] = [];
  let managementView = false;
  let delayResourceRefresh = false;
  const waitingResourceReads: Array<(response: Response) => void> = [];
  let publicReadDuration = resource.slotDurationMinutes;
  const south = {
    ...resource,
    id: "field-2",
    name: "South field",
    baseRateMinor: 30000,
    currency: "TND",
  };
  let refreshes = 0;
  let scheduleWriteRejected = false;
  const place = {
    id: "place-1",
    name: "Tunis Football",
    countryCode: "TN",
    timezone: "Africa/Tunis",
    images: [],
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname;
    if (path === "/api/v1/pitch/place-1/manage")
      return Response.json({
        place,
        verifiedOwnership: true,
        pendingApplication: null,
        latestRejectedApplication: null,
        approvedPitch: {
          id: "pitch-1",
          summary: "Football",
          hourlyRateMinor: 30000,
          currency: "TND",
        },
      });
    if (path === "/api/public/v1/pitch/place-1") {
      publicReadDuration = rates.slotDurationMinutes ?? resource.slotDurationMinutes;
      return Response.json({
        place,
        resources: [
          {
            resourceId: resource.id,
            name: resource.name,
            hasOpeningHours: saved.length > 0,
            hasPrice: rates.baseRateMinor !== null,
            slotDurationMinutes: publicReadDuration,
          },
          {
            resourceId: south.id,
            name: south.name,
            hasOpeningHours: savedSouth.length > 0,
            hasPrice: true,
          },
          ...(additionalField && !additionalField.archivedAt
            ? [
                {
                  resourceId: additionalField.id,
                  name: additionalField.name,
                  hasOpeningHours: false,
                  hasPrice: false,
                  slotDurationMinutes: additionalField.slotDurationMinutes,
                },
              ]
            : []),
        ],
      });
    }
    if (path === "/api/v1/pitch/places/place-1/bookings")
      return Response.json({ items: [], nextCursor: null });
    if (path.endsWith("/calendar/month"))
      return Response.json({ month: url.searchParams.get("month"), days: [] });
    if (path.endsWith("/calendar/day"))
      return Response.json({ date: url.searchParams.get("date"), slots: [] });
    if (
      path === "/api/v1/pitch/place-1/resources/field-3" &&
      init?.method === "DELETE" &&
      additionalField
    ) {
      fieldWrites.push({ method: init.method, path });
      additionalField = { ...additionalField, archivedAt: "2026-12-04T10:00:00.000Z" };
      return Response.json(additionalField);
    }
    if (path === "/api/v1/pitch/place-1/resources") {
      if (init?.method === "POST") {
        fieldWrites.push({ method: init.method, path });
        additionalField = {
          ...resource,
          ...(JSON.parse(String(init.body)) as PitchResourceCreateInput),
          id: "field-3",
        };
        return Response.json(additionalField, { status: 201 });
      }
      if (delayResourceRefresh) return new Promise((resolve) => waitingResourceReads.push(resolve));
      const north = {
        ...resource,
        slotDurationMinutes: rates.slotDurationMinutes ?? resource.slotDurationMinutes,
        baseRateMinor: rates.baseRateMinor,
        currency: rates.currency,
      };
      return Response.json(
        managementView ? [north, south, ...(additionalField ? [additionalField] : [])] : [north],
      );
    }
    if (path === "/api/v1/pitch/place-1/resources/field-1/rates") {
      if (init?.method === "PUT") {
        rates = JSON.parse(String(init.body)) as PitchResourcePricingUpdateInput;
        rateWrites.push(rates);
      }
      return Response.json({
        ...rates,
        revision: "a".repeat(64),
        rules: rates.rules.map((rule, index) => ({ ...rule, id: `rule-${index}` })),
      });
    }
    const isSouth = path === "/api/v1/pitch/place-1/resources/field-2/schedule";
    if (!isSouth && path !== "/api/v1/pitch/place-1/resources/field-1/schedule") {
      throw new Error(`Unexpected route: ${path}`);
    }
    if (init?.method === "PUT") {
      writes.push(JSON.parse(String(init.body)) as PitchResourceScheduleEntry[]);
      if (scheduleWriteRejected) {
        return Response.json(
          { error: { message: "This change conflicts with an active Pitch booking" } },
          { status: 409 },
        );
      }
      if (isSouth) savedSouth = writes.at(-1)!;
      else saved = writes.at(-1)!;
    } else reads.push(path);
    return Response.json(
      (isSouth ? savedSouth : saved).map((window, index) => ({
        ...window,
        id: `window-${index}`,
        createdAt: "2026-12-04T00:00:00.000Z",
        updatedAt: "2026-12-04T00:00:00.000Z",
      })),
    );
  }) as typeof fetch;

  function StandaloneManager({ readOnly }: { readonly readOnly: boolean }) {
    const [target, setTarget] = React.useState<PitchResourceEditorTarget | null>(null);
    return React.createElement(
      React.Fragment,
      null,
      !target && !readOnly
        ? React.createElement(
            React.Fragment,
            null,
            React.createElement(
              "button",
              { onClick: () => setTarget({ editor: "schedule", resourceId: "field-1" }) },
              "Opening hours",
            ),
            React.createElement(
              "button",
              { onClick: () => setTarget({ editor: "pricing", resourceId: "field-1" }) },
              "Manage rates",
            ),
          )
        : !target && readOnly
          ? React.createElement(
              "button",
              { onClick: () => setTarget({ editor: "manage" }) },
              "View field rates",
            )
          : null,
      React.createElement(PitchResourceManager, {
        placeId: "place-1",
        readOnly,
        venueTimeZoneReady: true,
        venueTimeZone: "Africa/Tunis",
        managedResources: { status: "ready", items: [resource] },
        onSetupChanged: () => {
          refreshes += 1;
        },
        setupEditor: target,
        onOpenEditor: setTarget,
        onCloseEditor: () => setTarget(null),
      }),
    );
  }

  return {
    cleanup,
    fireEvent,
    reads,
    rateWrites,
    fieldWrites,
    writes,
    waitFor,
    within,
    refreshes: () => refreshes,
    delayOwnerRefresh: () => {
      delayResourceRefresh = true;
    },
    failOwnerRefresh: () => {
      delayResourceRefresh = false;
      for (const resolve of waitingResourceReads.splice(0)) {
        resolve(
          Response.json(
            { error: { message: "Pitch fields temporarily unavailable" } },
            { status: 503 },
          ),
        );
      }
    },
    pendingResourceReads: () => waitingResourceReads.length,
    publicReadDuration: () => publicReadDuration,
    rejectScheduleWrite: () => {
      scheduleWriteRejected = true;
    },
    showManage: () => {
      managementView = true;
      saved = [{ weekday: "MONDAY", startMinute: 450, endMinute: 810 }];
      return render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(BrowserRouter, null, React.createElement(PitchManagePage)),
        ),
      );
    },
    show: (readOnly = false) =>
      render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(StandaloneManager, { readOnly }),
        ),
      ),
  };
}

test("setup actions open each exact field editor and only saved changes make that field ready", () =>
  withOwner(async ({ showManage, fireEvent, reads, within }) => {
    const view = showManage();
    const setup = within(await view.findByRole("region", { name: "Set up your bookings" }));
    await setup.findByText("North field: setup incomplete");
    assert.equal(view.queryByLabelText("Field name"), null);
    assert.equal(view.queryByLabelText("Time zone"), null);
    fireEvent.click(setup.getByRole("button", { name: "Edit venue location" }));
    const venueZone = await view.findByLabelText(/^Time zone/);
    assert.equal((venueZone as HTMLInputElement).value, "Africa/Tunis");
    fireEvent.click(view.getByRole("button", { name: "Discard and close" }));
    assert.equal(view.queryByLabelText(/^Time zone/), null);
    assert.ok(setup.getByText(/Tunisia · Africa\/Tunis/));
    fireEvent.click(setup.getByRole("button", { name: "Edit field North field" }));
    const name = await view.findByLabelText<HTMLInputElement>("Field name");
    assert.equal(name.value, "North field");
    assert.equal(
      document.activeElement,
      view.getByRole("region", { name: "Edit field North field" }),
    );
    assert.equal((setup.getByLabelText("Selected field") as HTMLSelectElement).disabled, true);
    fireEvent.change(name, { target: { value: "Unsaved name" } });
    fireEvent.click(view.getByRole("button", { name: "Discard and close" }));
    assert.equal(view.queryByLabelText("Field name"), null);
    fireEvent.change(setup.getByLabelText("Selected field"), { target: { value: "field-2" } });
    assert.ok(setup.getByText("South field: setup incomplete"));
    fireEvent.click(setup.getByRole("button", { name: "Edit field South field" }));
    const southName = await view.findByLabelText<HTMLInputElement>("Field name");
    assert.equal(southName.value, "South field");
    assert.equal(
      document.activeElement,
      view.getByRole("region", { name: "Edit field South field" }),
    );
    fireEvent.click(view.getByRole("button", { name: "Discard and close" }));
    fireEvent.change(setup.getByLabelText("Selected field"), { target: { value: "field-1" } });
    fireEvent.click(setup.getByRole("button", { name: "Set up pricing for North field" }));
    const hourly = await view.findByLabelText("Standard hourly rate");
    assert.equal(
      document.activeElement,
      view.getByRole("region", { name: "Pricing for North field" }),
    );
    assert.deepEqual(reads, []);
    fireEvent.change(hourly, { target: { value: "0" } });
    fireEvent.click(view.getByRole("button", { name: "Save rates" }));
    await setup.findByText("North field: ready to accept bookings");
    assert.equal(view.queryByLabelText("Standard hourly rate"), null);

    fireEvent.change(setup.getByLabelText("Selected field"), { target: { value: "field-2" } });
    assert.ok(setup.getByText("South field: setup incomplete"));
    fireEvent.click(setup.getByRole("button", { name: "Set up opening hours for South field" }));
    const monday = await view.findByRole("button", { name: "Add Monday opening period" });
    assert.equal(
      document.activeElement,
      view.getByRole("region", { name: "Opening hours for South field" }),
    );
    assert.deepEqual(reads, ["/api/v1/pitch/place-1/resources/field-2/schedule"]);
    fireEvent.click(monday);
    fireEvent.change(view.getByLabelText("Monday period 1 starts"), { target: { value: "07:30" } });
    fireEvent.change(view.getByLabelText("Monday period 1 ends"), { target: { value: "13:30" } });
    assert.ok(setup.getByText("South field: setup incomplete"));
    fireEvent.click(view.getByRole("button", { name: "Save weekly opening hours" }));
    await setup.findByText("South field: ready to accept bookings");
    assert.equal(view.queryByLabelText("Monday period 1 starts"), null);
  }));

test("setup waits for the saved owner fields after a duration and rates change, including a failed refresh", () =>
  withOwner(
    async ({
      showManage,
      fireEvent,
      reads,
      within,
      waitFor,
      delayOwnerRefresh,
      failOwnerRefresh,
      pendingResourceReads,
      publicReadDuration,
    }) => {
      const view = showManage();
      const setup = within(await view.findByRole("region", { name: "Set up your bookings" }));
      await setup.findByText("North field: setup incomplete");
      fireEvent.click(setup.getByRole("button", { name: "Set up pricing for North field" }));
      const hourly = await view.findByLabelText("Standard hourly rate");
      fireEvent.change(hourly, { target: { value: "40" } });
      fireEvent.click(view.getByRole("button", { name: "120 min" }));
      delayOwnerRefresh();
      fireEvent.click(view.getByRole("button", { name: "Save rates" }));
      await view.findByText("Rental rates saved.");
      await waitFor(() => {
        assert.equal(publicReadDuration(), 120);
        assert.ok(pendingResourceReads() > 0);
        assert.ok(
          setup.getByRole<HTMLButtonElement>("button", {
            name: "Edit opening hours for North field",
          }).disabled,
        );
      });
      assert.equal(setup.queryByText("90 minutes", { exact: false }), null);
      assert.deepEqual(reads, []);

      failOwnerRefresh();
      await view.findAllByText("Pitch fields temporarily unavailable");
      assert.ok(
        setup.getByRole<HTMLButtonElement>("button", { name: "Edit opening hours for North field" })
          .disabled,
      );
      assert.equal(setup.queryByText("North field: ready to accept bookings"), null);

      fireEvent.click(view.getByRole("button", { name: "Retry loading fields" }));
      await setup.findByText("North field: ready to accept bookings");
      assert.ok(setup.getByText("North field · 5 a side · 120 minutes"));
      assert.ok(setup.getByText("40 TND / hour"));
      fireEvent.click(setup.getByRole("button", { name: "Edit opening hours for North field" }));
      assert.ok(await view.findByText(/120-minute rental slots/));
      assert.ok(await view.findByText("3 full slots"));
      assert.deepEqual(reads, ["/api/v1/pitch/place-1/resources/field-1/schedule"]);
    },
  ));

test("a verified Pitch owner can set recurring windows and read them back on remount", () =>
  withOwner(async ({ show, fireEvent, reads, writes, refreshes }) => {
    const view = show();
    fireEvent.click(await view.findByRole("button", { name: "Opening hours" }));
    const addMonday = await view.findByRole("button", { name: "Add Monday opening period" });
    assert.ok(view.getByText(/90-minute rental slots.*Africa\/Tunis/));
    fireEvent.click(addMonday);
    fireEvent.change(view.getByLabelText("Monday period 1 starts"), { target: { value: "07:30" } });
    fireEvent.change(view.getByLabelText("Monday period 1 ends"), { target: { value: "13:30" } });
    fireEvent.click(addMonday);
    fireEvent.change(view.getByLabelText("Monday period 2 starts"), { target: { value: "12:00" } });
    fireEvent.change(view.getByLabelText("Monday period 2 ends"), { target: { value: "22:00" } });
    fireEvent.click(view.getByRole("button", { name: "Save weekly opening hours" }));
    assert.match(view.getByRole("alert").textContent ?? "", /cannot overlap/i);
    assert.equal(writes.length, 0);
    fireEvent.change(view.getByLabelText("Monday period 2 starts"), { target: { value: "16:00" } });
    assert.ok(view.getByText("8 full slots total"));
    fireEvent.click(view.getByRole("button", { name: "Add Wednesday opening period" }));
    fireEvent.change(view.getByLabelText("Wednesday period 1 starts"), {
      target: { value: "07:30" },
    });
    fireEvent.change(view.getByLabelText("Wednesday period 1 ends"), {
      target: { value: "10:00" },
    });
    assert.ok(view.getByText("1 full slot · 60 unused minutes"));
    fireEvent.click(view.getByLabelText("Open on Thursday"));
    fireEvent.change(view.getByLabelText("Thursday period 1 starts"), {
      target: { value: "08:00" },
    });
    fireEvent.change(view.getByLabelText("Thursday period 1 ends"), { target: { value: "09:00" } });
    fireEvent.click(view.getByRole("button", { name: "Add Thursday opening period" }));
    fireEvent.change(view.getByLabelText("Thursday period 2 starts"), {
      target: { value: "12:00" },
    });
    fireEvent.change(view.getByLabelText("Thursday period 2 ends"), { target: { value: "13:00" } });
    assert.ok(view.getByText("0 full slots total"));
    fireEvent.click(view.getByLabelText("Open on Thursday"));
    fireEvent.change(view.getByLabelText("Copy from"), { target: { value: "WEDNESDAY" } });
    fireEvent.click(view.getByRole("checkbox", { name: "Sunday" }));
    fireEvent.click(view.getByRole("checkbox", { name: "Saturday" }));
    fireEvent.click(view.getByRole("button", { name: "Copy opening periods" }));
    assert.equal(writes.length, 0);
    fireEvent.click(view.getByRole("button", { name: "Save weekly opening hours" }));
    await view.findByText("Weekly opening hours saved.");
    assert.equal(refreshes(), 1);
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0]?.slice(0, 2), [
      { weekday: "MONDAY", startMinute: 450, endMinute: 810 },
      { weekday: "MONDAY", startMinute: 960, endMinute: 1320 },
    ]);
    assert.deepEqual(writes[0]?.slice(2), [
      { weekday: "WEDNESDAY", startMinute: 450, endMinute: 600 },
      { weekday: "SATURDAY", startMinute: 450, endMinute: 600 },
      { weekday: "SUNDAY", startMinute: 450, endMinute: 600 },
    ]);

    view.unmount();
    const reopened = show();
    fireEvent.click(await reopened.findByRole("button", { name: "Opening hours" }));
    assert.equal(
      ((await reopened.findByLabelText("Sunday period 1 ends")) as HTMLInputElement).value,
      "10:00",
    );
    assert.equal(reopened.queryByLabelText("Tuesday period 1 starts"), null);
    assert.equal(reads.length, 2);
  }));

test("failed schedule save keeps drafts intact and does not refresh calendar setup", () =>
  withOwner(async ({ show, fireEvent, rejectScheduleWrite, writes, refreshes }) => {
    const view = show();
    fireEvent.click(await view.findByRole("button", { name: "Opening hours" }));
    fireEvent.click(await view.findByRole("button", { name: "Add Sunday opening period" }));
    fireEvent.change(view.getByLabelText("Sunday period 1 starts"), { target: { value: "22:00" } });
    fireEvent.change(view.getByLabelText("Sunday period 1 ends"), { target: { value: "24:00" } });
    rejectScheduleWrite();
    fireEvent.click(view.getByRole("button", { name: "Save weekly opening hours" }));
    await view.findByRole("alert");
    assert.equal(refreshes(), 0);
    assert.deepEqual(writes[0], [{ weekday: "SUNDAY", startMinute: 1320, endMinute: 1440 }]);
    assert.equal((view.getByLabelText("Sunday period 1 ends") as HTMLInputElement).value, "24:00");
    fireEvent.click(view.getByRole("button", { name: "Remove Sunday period 1" }));
    assert.equal(view.queryByLabelText("Sunday period 1 starts"), null);
    view.unmount();
    const readOnly = show(true);
    fireEvent.click(readOnly.getByRole("button", { name: "View field rates" }));
    assert.equal(
      (await readOnly.findByRole("button", { name: "View rates" })).textContent,
      "View rates",
    );
    assert.equal(readOnly.queryByRole("button", { name: "Add field" }), null);
    assert.equal(readOnly.queryByRole("button", { name: "Archive" }), null);
    fireEvent.click(readOnly.getByRole("button", { name: "View rates" }));
    assert.ok((await readOnly.findByLabelText<HTMLInputElement>("Standard hourly rate")).disabled);
    assert.equal(readOnly.queryByRole("button", { name: "Save rates" }), null);
  }));

test("field pricing previews slot prices without treating zero as unconfigured", () =>
  withOwner(async ({ show, fireEvent }) => {
    const view = show();
    fireEvent.click(await view.findByRole("button", { name: "Manage rates" }));
    const hourly = await view.findByLabelText("Standard hourly rate");
    fireEvent.change(hourly, { target: { value: "60" } });
    assert.ok(view.getByText("90 TND", { exact: true }));
    fireEvent.change(hourly, { target: { value: "0" } });
    assert.ok(view.getByText("0 TND", { exact: true }));
  }));

test("blank rates never become zero and a collapsed peak rule stays saved", () =>
  withOwner(async ({ show, fireEvent, rateWrites, waitFor }) => {
    const view = show();
    fireEvent.click(await view.findByRole("button", { name: "Manage rates" }));
    let hourly = await view.findByLabelText("Standard hourly rate");
    let form = view.getByRole("button", { name: "Save rates" }).closest("form")!;
    fireEvent.submit(form);
    assert.match(
      (await view.findByRole("alert")).textContent ?? "",
      /enter a standard hourly rate/i,
    );
    assert.equal(rateWrites.length, 0);

    fireEvent.change(hourly, { target: { value: "12.3456" } });
    fireEvent.submit(form);
    assert.match(view.getByRole("alert").textContent ?? "", /3 decimal/i);
    assert.equal(rateWrites.length, 0);

    fireEvent.change(hourly, { target: { value: "12.345" } });
    fireEvent.click(view.getByText("Advanced pricing"));
    fireEvent.click(view.getByRole("button", { name: "Add peak window" }));
    const peak = view.getByLabelText("Peak hourly rate");
    assert.equal((peak as HTMLInputElement).value, "");
    fireEvent.submit(form);
    await waitFor(() => assert.equal(rateWrites.length, 1));
    assert.deepEqual(rateWrites[0], {
      baseRateMinor: 12345,
      currency: "TND",
      rules: [],
      expectedRevision: "a".repeat(64),
    });
    await view.findByText("Rental rates saved.");
    fireEvent.click(await view.findByRole("button", { name: "Manage rates" }));
    hourly = await view.findByLabelText("Standard hourly rate");
    form = view.getByRole("button", { name: "Save rates" }).closest("form")!;

    fireEvent.click(view.getByText("Advanced pricing"));
    fireEvent.click(view.getByRole("button", { name: "Add peak window" }));
    fireEvent.change(view.getByLabelText("Peak hourly rate"), { target: { value: "0" } });
    fireEvent.change(hourly, { target: { value: "0" } });
    fireEvent.submit(form);
    await waitFor(() => assert.equal(rateWrites.length, 2));
    assert.deepEqual(rateWrites[1], {
      baseRateMinor: 0,
      currency: "TND",
      rules: [{ weekday: "MONDAY", startMinute: 1020, endMinute: 1320, priceMinor: 0 }],
      expectedRevision: "a".repeat(64),
    });
    await view.findByText("Rental rates saved.");
    fireEvent.click(await view.findByRole("button", { name: "Manage rates" }));
    hourly = await view.findByLabelText("Standard hourly rate");
    form = view.getByRole("button", { name: "Save rates" }).closest("form")!;

    assert.equal(view.getByText("Advanced pricing").closest("details")?.open, false);
    fireEvent.change(hourly, { target: { value: "20" } });
    fireEvent.submit(form);
    await waitFor(() => assert.equal(rateWrites.length, 3));
    assert.deepEqual(rateWrites[2], { ...rateWrites[1], baseRateMinor: 20000 });
  }));

test("guided field inventory opens one editor and returns to setup after cancel, creation and archive", () =>
  withOwner(async ({ showManage, fireEvent, within, waitFor, fieldWrites }) => {
    const view = showManage();
    const setup = within(await view.findByRole("region", { name: "Set up your bookings" }));
    await setup.findByText("North field: setup incomplete");
    const launcher = () =>
      setup.getByRole<HTMLButtonElement>("button", { name: "Add or archive fields" });
    const panel = () => view.getByRole("region", { name: "Add or archive fields" });
    assert.equal(view.queryByText("Manage rentable fields"), null);
    assert.equal(view.queryByRole("button", { name: "Add field" }), null);
    launcher().focus();
    fireEvent.click(launcher());
    assert.ok(launcher().disabled);
    assert.ok(document.activeElement === panel(), "inventory receives focus");
    fireEvent.click(within(panel()).getByRole("button", { name: "Add field" }));
    assert.equal(view.queryByRole("region", { name: "Add or archive fields" }), null);
    const create = within(view.getByRole("region", { name: "Add a rentable field" }));
    fireEvent.change(create.getByLabelText("Field name"), { target: { value: "Discarded field" } });
    fireEvent.click(create.getByRole("button", { name: "Discard and close" }));
    await waitFor(() => assert.ok(document.activeElement === launcher(), "focus returns to setup"));
    assert.equal(fieldWrites.length, 0);

    fireEvent.click(launcher());
    fireEvent.click(within(panel()).getByRole("button", { name: "Add field" }));
    const editor = within(view.getByRole("region", { name: "Add a rentable field" }));
    fireEvent.change(editor.getByLabelText("Field name"), { target: { value: "East field" } });
    fireEvent.click(editor.getByRole("button", { name: "Add field" }));
    await view.findByText("Field added.");
    await setup.findByRole("option", { name: "East field" });
    assert.equal(view.queryByRole("region", { name: "Add a rentable field" }), null);
    assert.ok(!launcher().disabled);

    fireEvent.click(launcher());
    const east = within(panel()).getByRole("heading", { name: "East field" }).closest("article");
    assert.ok(east);
    const field = within(east);
    fireEvent.click(field.getByRole("button", { name: "Archive" }));
    fireEvent.click(field.getByRole("button", { name: "Keep field" }));
    assert.equal(fieldWrites.length, 1);
    fireEvent.click(field.getByRole("button", { name: "Archive" }));
    fireEvent.click(field.getByRole("button", { name: "Confirm archive" }));
    await view.findByText("Field archived. Its rental history remains.");
    await waitFor(() => assert.equal(launcher().disabled, false));
    assert.equal(view.queryByRole("region", { name: "Add or archive fields" }), null);
    assert.equal(setup.queryByRole("option", { name: "East field" }), null);
    assert.ok(
      await within(view.getByRole("region", { name: "Field calendar" })).findByRole("option", {
        name: "East field · archived",
      }),
    );
    assert.deepEqual(fieldWrites, [
      { method: "POST", path: "/api/v1/pitch/place-1/resources" },
      { method: "DELETE", path: "/api/v1/pitch/place-1/resources/field-3" },
    ]);
  }));
