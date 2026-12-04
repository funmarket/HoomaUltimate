import assert from "node:assert/strict";
import test from "node:test";
import { calendarFields } from "./helpers/pitch-owner-calendar-fixture.js";
import {
  pitchCalendarDateLabel,
  shiftPitchCalendarDate,
} from "../packages/frontend/src/pitch/pitch-calendar-time.js";

test("owner calendar hides stale controls on pending or rejected inventory and keeps archived history read-only", async (t) => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    [...keys, "React", "fetch"].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  const today = "2030-06-15";
  const startsAt = `${today}T10:00:00.000Z`;
  const endsAt = `${today}T11:00:00.000Z`;
  const inventoryReads: Array<(response: Response) => void> = [];
  const bookingReads: Array<(response: Response) => void> = [];
  const calendarReads: string[] = [];
  let unapprovedIndoor = false;
  let archiveIndoorOn: "month" | "day" | "both" | null = null;
  let cleanup: (() => void) | undefined;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(`${today}T09:00:00Z`) });
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/resources")) {
      return new Promise<Response>((resolve) => inventoryReads.push(resolve));
    }
    if (url.pathname.endsWith("/bookings/booking-1")) {
      return new Promise<Response>((resolve) => bookingReads.push(resolve));
    }
    calendarReads.push(url.pathname);
    const resourceId = url.pathname.includes("field-2") ? "field-2" : "field-1";
    const resourceName = calendarFields.find((field) => field.id === resourceId)!.name;
    const projection = url.pathname.endsWith("/calendar/month") ? "month" : "day";
    const archived =
      resourceId === "field-2" && (archiveIndoorOn === projection || archiveIndoorOn === "both");
    const common = {
      resourceId,
      resourceName,
      timeZone: "Africa/Tunis",
      bookable: false,
      unavailableReason: archived
        ? "RESOURCE_ARCHIVED"
        : unapprovedIndoor && resourceId === "field-2" && projection === "day"
          ? "PITCH_NOT_APPROVED"
          : "SETUP_INCOMPLETE",
    };
    return projection === "month"
      ? Response.json({ ...common, month: url.searchParams.get("month"), days: [] })
      : Response.json({
          ...common,
          date: url.searchParams.get("date"),
          slots: [
            {
              status: "RESERVED",
              bookingId: "booking-1",
              startsAt,
              endsAt,
              amountMinor: 35000,
              currency: "TND",
              paymentStatus: "PAID",
            },
            { status: "BLOCKED", blockId: "block-1", startsAt, endsAt, reason: "MAINTENANCE" },
          ],
        });
  }) as typeof fetch;

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const library = await import("@testing-library/react");
    cleanup = library.cleanup;
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { createPitchApi } = await import("../packages/frontend/src/pitch/api.ts");
    const { PitchOwnerCalendar } =
      await import("../packages/frontend/src/pitch/PitchOwnerCalendar.tsx");
    const { usePitchManagedResources } =
      await import("../packages/frontend/src/pitch/usePitchManagedResources.ts");
    const api = createPitchApi({ baseUrl: "http://localhost" });
    const transport = { baseUrl: "http://localhost" };
    const protectedError = (_reason: unknown, fallback: string) => fallback;
    function Screen({ revision }: { revision: number }) {
      const managedResources = usePitchManagedResources(api, "place-1", revision, protectedError);
      return React.createElement(
        HoomaFrontendProvider,
        { transport },
        React.createElement(PitchOwnerCalendar, {
          placeId: "place-1",
          venueTimeZone: "Africa/Tunis",
          managedResources,
          setupRevision: revision,
        }),
      );
    }

    const view = library.render(React.createElement(Screen, { revision: 0 }));
    const visible = (text: string) => view.findByText(text, {}, { timeout: 4000 });
    const selectedDay = () =>
      view.getByText("SELECTED DAY").parentElement!.querySelector("h4")?.textContent;
    await library.waitFor(() => assert.equal(inventoryReads.length, 1));
    await library.act(async () => {
      inventoryReads[0]!(Response.json(calendarFields));
    });
    library.fireEvent.change(view.getByLabelText("Calendar field"), {
      target: { value: "field-2" },
    });
    await visible("Blocked · maintenance");
    const chosenDay = selectedDay();
    assert.ok(chosenDay);
    library.fireEvent.click(view.getByRole("button", { name: /Show reservation details/ }));
    await library.waitFor(() => assert.equal(bookingReads.length, 1));
    library.fireEvent.click(view.getByRole("button", { name: "Add phone reservation or block" }));
    assert.ok(view.getByRole("button", { name: "Record phone reservation" }));

    const readCount = calendarReads.length;
    const assertNoStaleControls = () => {
      assert.ok(view.getByRole("heading", { name: "Field calendar" }));
      assert.equal(view.queryByLabelText("Calendar field"), null);
      assert.equal(view.queryByText("Blocked · maintenance"), null);
      assert.equal(view.queryByRole("button", { name: /reservation details/ }), null);
      assert.equal(view.queryByRole("button", { name: "Record phone reservation" }), null);
      assert.equal(view.queryByRole("button", { name: "Add phone reservation or block" }), null);
      assert.equal(view.queryByText("Add a rentable field to create its calendar."), null);
    };
    view.rerender(React.createElement(Screen, { revision: 1 }));
    assert.ok(view.getByText("Loading fields…"));
    assertNoStaleControls();
    await library.waitFor(() => assert.equal(inventoryReads.length, 2));
    await library.act(async () => {
      bookingReads[0]!(
        Response.json({ id: "booking-1", customer: { displayName: "Old booking response" } }),
      );
      inventoryReads[1]!(Response.json({ error: { message: "Offline" } }, { status: 503 }));
    });
    assert.equal(view.getByRole("alert").textContent, "Unable to load Pitch fields");
    assertNoStaleControls();
    assert.equal(
      calendarReads.length,
      readCount,
      "inventory has no secondary calendar reads while unavailable",
    );

    view.rerender(React.createElement(Screen, { revision: 2 }));
    await library.waitFor(() => assert.equal(inventoryReads.length, 3));
    await library.act(async () => {
      inventoryReads[2]!(Response.json(calendarFields));
    });
    await visible("Blocked · maintenance");
    assert.equal((view.getByLabelText("Calendar field") as HTMLSelectElement).value, "field-2");
    assert.equal(selectedDay(), chosenDay);
    assert.ok(view.getByRole("button", { name: /Show reservation details/ }));
    assert.equal(view.queryByText("Old booking response"), null);
    assert.equal(view.queryByRole("button", { name: "Record phone reservation" }), null);
    assert.equal(bookingReads.length, 1);

    // A calendar projection can observe the archive before the field inventory changes.
    for (const projection of ["day", "month"] as const) {
      let activeDate = today;
      library.fireEvent.click(view.getByRole("button", { name: "Add phone reservation or block" }));
      assert.ok(view.getByRole("button", { name: "Record phone reservation" }));
      archiveIndoorOn = projection;
      const steps = projection === "month" ? 3 : 1;
      for (let step = 0; step < steps; step += 1) {
        activeDate = shiftPitchCalendarDate(activeDate, 7);
        library.fireEvent.click(view.getByRole("button", { name: "Next seven days" }));
        await library.waitFor(() =>
          assert.equal(selectedDay(), pitchCalendarDateLabel(activeDate)),
        );
      }
      await visible("This field is archived and cannot accept new bookings.");
      await visible("Blocked · maintenance");
      assert.equal((view.getByLabelText("Calendar field") as HTMLSelectElement).value, "field-2");
      assert.ok(view.getByRole("option", { name: "Indoor field" }), "inventory is still active");
      assert.ok(
        (view.getByRole("button", { name: "Add phone reservation or block" }) as HTMLButtonElement)
          .disabled,
      );
      assert.equal(view.queryByRole("button", { name: "Record phone reservation" }), null);
      assert.equal(view.queryByRole("button", { name: "Remove block" }), null);
      assert.ok(view.getByRole("button", { name: /Show reservation details/ }));

      archiveIndoorOn = null;
      for (let step = 0; step < steps; step += 1) {
        activeDate = shiftPitchCalendarDate(activeDate, -7);
        library.fireEvent.click(view.getByRole("button", { name: "Previous seven days" }));
        await library.waitFor(() =>
          assert.equal(selectedDay(), pitchCalendarDateLabel(activeDate)),
        );
      }
      await view.findByRole("button", { name: "Remove block" }, { timeout: 4000 });
      assert.equal(view.queryByRole("button", { name: "Record phone reservation" }), null);
    }

    // Day authorization can observe lost approval before month or inventory.
    const blockAction = () =>
      view.getByRole<HTMLButtonElement>("button", { name: "Add phone reservation or block" });
    library.fireEvent.click(blockAction());
    unapprovedIndoor = true;
    library.fireEvent.click(view.getByRole("button", { name: "Next seven days" }));
    await visible("This Pitch is not currently approved for bookings.");
    assert.ok(blockAction().disabled);
    assert.equal(view.queryByRole("button", { name: "Record phone reservation" }), null);
    unapprovedIndoor = false;

    view.rerender(React.createElement(Screen, { revision: 3 }));
    await library.waitFor(() => assert.equal(inventoryReads.length, 4));
    archiveIndoorOn = "both";
    const archived = [calendarFields[0], { ...calendarFields[1], archivedAt: startsAt }];
    await library.act(async () => {
      inventoryReads[3]!(Response.json(archived));
    });
    assert.equal((view.getByLabelText("Calendar field") as HTMLSelectElement).value, "field-1");
    library.fireEvent.change(view.getByLabelText("Calendar field"), {
      target: { value: "field-2" },
    });
    assert.ok(await visible("This field is archived and cannot accept new bookings."));
    assert.ok(await visible("Blocked · maintenance"));
    assert.ok(view.getByRole("button", { name: /Show reservation details/ }));
    assert.ok(
      (view.getByRole("button", { name: "Add phone reservation or block" }) as HTMLButtonElement)
        .disabled,
    );
    assert.equal(view.queryByRole("button", { name: "Remove block" }), null);
    assert.equal(inventoryReads.length, 4, "only the canonical resource hook loads inventory");
  } finally {
    cleanup?.();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
