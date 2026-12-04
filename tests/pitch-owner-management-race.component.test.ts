import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

async function withManagementView(
  placeId: string,
  fetch: typeof globalThis.fetch,
  run: (context: Awaited<ReturnType<typeof renderManagement>>) => Promise<void>,
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: `http://localhost/pitch/manage?placeId=${placeId}`,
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
  let cleanup: (() => void) | undefined;
  try {
    const React = await import("react");
    for (const key of keys) {
      Object.defineProperty(globalThis, key, {
        configurable: true,
        value: key === "React" ? React : (dom.window as unknown as Record<string, unknown>)[key],
      });
    }
    globalThis.fetch = fetch;
    const context = await renderManagement();
    cleanup = context.cleanup;
    await run(context);
  } finally {
    cleanup?.();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
}

async function renderManagement() {
  const React = await import("react");
  const { act, render, fireEvent, waitFor, within, cleanup } =
    await import("@testing-library/react");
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
  return {
    act,
    fireEvent,
    waitFor,
    within,
    cleanup,
    view,
    navigate: (url: string) => navigate(url),
  };
}

function management(placeId: string, name: string, verifiedOwnership: boolean) {
  return {
    place: { id: placeId, name, countryCode: "TN", timezone: "Africa/Tunis", images: [] },
    verifiedOwnership,
    approvedPitch: { id: "pitch-1", summary: "", hourlyRateMinor: 40000, currency: "TND" },
    pendingApplication: null,
    latestRejectedApplication: null,
  };
}

test("an old management response cannot unlock controls for a different venue", async () => {
  const pending = new Map<string, (response: Response) => void>();
  await withManagementView(
    "previous",
    async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("/manage")) {
        return new Promise((resolve) => pending.set(path.split("/").at(-2)!, resolve));
      }
      return Response.json([]);
    },
    async ({ act, waitFor, view, navigate }) => {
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
        pending.get("previous")!(Response.json(management("previous", "The old venue", true))),
      );
      assert.equal(view.queryByText("The old venue"), null);
      assert.equal(view.queryByRole("region", { name: "Set up your bookings" }), null);
      assert.ok(view.getByText("Not a verified owner"));
    },
  );
});

for (const access of ["admin", "denied", "resource-denied"] as const) {
  test(`same-place setup refresh removes stale owner authority before ${access} response`, async () => {
    const placeId = "place-1";
    const placeName = "North Venue";
    const field = {
      id: "field-1",
      placeId,
      name: "North field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      floodlit: false,
      slotDurationMinutes: 90,
      baseRateMinor: 40000,
      currency: "TND",
      archivedAt: null,
    };
    let managementReads = 0;
    let bookingReads = 0;
    let finishManagementRead: ((response: Response) => void) | undefined;
    await withManagementView(
      placeId,
      async (input, init) => {
        const url = new URL(String(input));
        const path = url.pathname;
        if (path === `/api/v1/pitch/${placeId}/manage`) {
          managementReads += 1;
          if (managementReads === 1) return Response.json(management(placeId, placeName, true));
          return new Promise((resolve) => {
            finishManagementRead = resolve;
          });
        }
        if (path === `/api/public/v1/pitch/${placeId}`)
          return Response.json({
            place: management(placeId, placeName, true).place,
            resources: [
              {
                resourceId: field.id,
                name: field.name,
                hasOpeningHours: true,
                hasPrice: true,
                slotDurationMinutes: field.slotDurationMinutes,
              },
            ],
          });
        if (path === `/api/v1/pitch/${placeId}/resources`) {
          if (access === "resource-denied" && managementReads === 2) {
            return Response.json(
              {
                error: {
                  code: "PITCH_MANAGEMENT_ACCESS_DENIED",
                  message: "Pitch field access changed",
                },
              },
              { status: 403 },
            );
          }
          return Response.json([field]);
        }
        if (path.endsWith("/rates")) {
          if (init?.method === "PUT")
            field.baseRateMinor = JSON.parse(String(init.body)).baseRateMinor;
          return Response.json({
            baseRateMinor: field.baseRateMinor,
            currency: field.currency,
            rules: [],
            slotDurationMinutes: field.slotDurationMinutes,
            revision: "a".repeat(64),
          });
        }
        if (path.endsWith("/calendar/month"))
          return Response.json({ month: url.searchParams.get("month"), days: [] });
        if (path.endsWith("/calendar/day"))
          return Response.json({ date: url.searchParams.get("date"), slots: [] });
        if (path.endsWith("/bookings")) {
          bookingReads += 1;
          return Response.json({ items: [], nextCursor: null });
        }
        return Response.json({});
      },
      async ({ act, fireEvent, waitFor, within, view }) => {
        const setup = within(await view.findByRole("region", { name: "Set up your bookings" }));
        await setup.findByText("North field: ready to accept bookings");
        assert.ok(view.getByRole("region", { name: "Booking management" }));
        await waitFor(() => assert.equal(bookingReads, 1));
        assert.ok(view.getByRole("region", { name: "Field calendar" }));
        fireEvent.click(setup.getByRole("button", { name: "Edit pricing for North field" }));
        const hourly = await view.findByLabelText("Standard hourly rate");
        fireEvent.change(hourly, { target: { value: "45" } });
        fireEvent.click(view.getByRole("button", { name: "Save rates" }));
        await view.findByText("Rental rates saved.");
        await waitFor(() => assert.equal(managementReads, 2));
        assert.equal(view.queryByRole("region", { name: "Booking management" }), null);
        assert.equal(view.queryByLabelText("Calendar field"), null);
        assert.equal(view.queryByRole("button", { name: "Archive" }), null);
        assert.equal(view.queryByRole("button", { name: "View field rates" }), null);
        assert.equal(view.queryByRole("button", { name: "Add phone reservation or block" }), null);
        assert.ok(
          setup.getByRole<HTMLButtonElement>("button", { name: "Edit venue location" }).disabled,
        );
        assert.equal(view.queryByRole("button", { name: "Save rates" }), null);

        await act(async () =>
          finishManagementRead!(
            access === "denied"
              ? Response.json({ error: { message: "Not a verified owner" } }, { status: 403 })
              : Response.json(management(placeId, placeName, access === "resource-denied")),
          ),
        );
        if (access === "resource-denied") {
          assert.ok((await view.findAllByText("Pitch field access changed")).length > 0);
          assert.equal(
            bookingReads,
            1,
            "do not fetch owner bookings again before resource authorization",
          );
          assert.equal(view.queryByRole("region", { name: "Booking management" }), null);
          assert.equal(view.queryByRole("region", { name: "Field calendar" }), null);
          assert.equal(view.queryByRole("button", { name: "Edit venue location" }), null);
          fireEvent.click(view.getByRole("button", { name: "Retry loading fields" }));
          await waitFor(() => assert.equal(managementReads, 3));
          await act(async () =>
            finishManagementRead!(Response.json(management(placeId, placeName, true))),
          );
          await view.findByText("North field: ready to accept bookings");
          assert.ok(view.getByRole("region", { name: "Booking management" }));
          return;
        }

        assert.equal(view.queryByRole("region", { name: "Set up your bookings" }), null);
        assert.equal(view.queryByRole("region", { name: "Booking management" }), null);
        assert.equal(view.queryByRole("region", { name: "Field calendar" }), null);
        if (access === "denied") {
          assert.ok(await view.findByText("Not a verified owner"));
          assert.equal(view.queryByText(placeName), null);
          assert.equal(view.queryByRole("button", { name: "View field rates" }), null);
          assert.equal(view.queryByRole("button", { name: "Add or archive fields" }), null);
          return;
        }
        assert.ok(await view.findByText(/Platform admin access is view-only/));
        assert.ok(view.getByRole("heading", { name: placeName }));
        fireEvent.click(await view.findByRole("button", { name: "View field rates" }));
        const readOnly = within(await view.findByRole("region", { name: "View field rates" }));
        assert.equal(readOnly.queryByRole("button", { name: "Archive" }), null);
        assert.equal(readOnly.queryByRole("button", { name: "Add field" }), null);
        assert.equal(view.queryByRole("button", { name: "Add phone reservation or block" }), null);
        fireEvent.click(readOnly.getByRole("button", { name: "View rates" }));
        assert.ok((await view.findByLabelText<HTMLInputElement>("Standard hourly rate")).disabled);
        assert.equal(view.queryByRole("button", { name: "Save rates" }), null);
      },
    );
  });
}
