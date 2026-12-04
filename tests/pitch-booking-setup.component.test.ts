import assert from "node:assert/strict";
import test from "node:test";
import type { PitchResourceSummary, PublicPitch } from "@hooma/contracts/pitch";
import { JSDOM } from "jsdom";
import type { PitchApi } from "../packages/frontend/src/pitch/api.js";

test("booking setup reflects saved fields, hours and pricing and ignores superseded reads", async () => {
  const dom = new JSDOM("<!doctype html><body></body>");
  const keys = ["window", "document", "navigator", "HTMLElement", "Node", "React"];
  const previous = keys.map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  let cleanup: (() => void) | undefined;
  try {
    const React = await import("react");
    for (const key of keys) {
      Object.defineProperty(globalThis, key, {
        configurable: true,
        writable: true,
        value: key === "React" ? React : (dom.window as unknown as Record<string, unknown>)[key],
      });
    }
    const {
      act,
      fireEvent,
      render,
      within,
      cleanup: unmount,
    } = await import("@testing-library/react");
    cleanup = unmount;
    const { PitchBookingSetup } =
      await import("../packages/frontend/src/pitch/PitchBookingSetup.js");
    const reads: Array<(pitch: PublicPitch) => void> = [];
    const rejects: Array<(error: Error) => void> = [];
    const api = {
      get: () =>
        new Promise<PublicPitch>((resolve, reject) => {
          reads.push(resolve);
          rejects.push(reject);
        }),
    } as unknown as PitchApi;
    const requests: unknown[] = [];
    function ownerField(
      id: string,
      name: string,
      baseRateMinor: number | null,
      archivedAt: string | null = null,
    ): PitchResourceSummary {
      return {
        id,
        name,
        format: "FIVE_V_FIVE",
        surfaceType: "ARTIFICIAL_TURF",
        environment: "OUTDOOR",
        floodlit: false,
        slotDurationMinutes: 90,
        baseRateMinor,
        currency: baseRateMinor === null ? null : "TND",
        sortOrder: 0,
        archivedAt,
        createdAt: "2026-12-04T00:00:00Z",
        updatedAt: "2026-12-04T00:00:00Z",
      };
    }
    const fieldA = ownerField("field-a", "Field A", null);
    const fieldB = ownerField("field-b", "Field B", 30_000);
    const pricedA = ownerField("field-a", "Field A", 40_000);
    let retries = 0;
    function state(
      locationReady: boolean,
      revision: number,
      items: readonly PitchResourceSummary[] = revision === 0
        ? []
        : [revision > 2 ? pricedA : fieldA, fieldB],
      managedLoading = false,
    ) {
      return React.createElement(PitchBookingSetup, {
        api,
        placeId: "venue-a",
        locationReady,
        revision,
        managedResources: managedLoading ? { status: "loading" } : { status: "ready", items },
        authorityReady: true,
        onRetry: () => {
          retries += 1;
        },
        onOpenEditor: (request: unknown) => requests.push(request),
      });
    }
    function result(resources: PublicPitch["resources"]) {
      return { resources } as PublicPitch;
    }
    const view = render(state(false, 0));
    await act(async () => reads[0]!(result([])));
    assert.equal(view.getByRole("status").textContent, "0 of 4 steps ready");
    view.rerender(state(true, 1));
    view.rerender(state(true, 2));
    assert.match(view.getByRole("status").textContent ?? "", /Checking field setup/);
    await act(async () =>
      reads[2]!(
        result([
          { resourceId: "field-a", name: "Field A", hasOpeningHours: true, hasPrice: false },
          { resourceId: "field-b", name: "Field B", hasOpeningHours: false, hasPrice: true },
        ]),
      ),
    );
    await act(async () => reads[1]!(result([])));
    assert.match(view.getByRole("status").textContent ?? "", /Field A: setup incomplete/);
    fireEvent.click(view.getByRole("button", { name: "Set up pricing for Field A" }));
    fireEvent.change(view.getByLabelText("Selected field"), { target: { value: "field-b" } });
    assert.match(view.getByRole("status").textContent ?? "", /Field B: setup incomplete/);
    fireEvent.click(view.getByRole("button", { name: "Set up opening hours for Field B" }));
    assert.deepEqual(requests, [
      { resourceId: "field-a", editor: "pricing" },
      { resourceId: "field-b", editor: "schedule" },
    ]);

    view.rerender(state(true, 3));
    await act(async () =>
      reads[3]!(
        result([
          { resourceId: "field-a", name: "Field A", hasOpeningHours: true, hasPrice: true },
          { resourceId: "field-b", name: "Field B", hasOpeningHours: false, hasPrice: true },
        ]),
      ),
    );
    const setup = within(view.getByRole("region", { name: "Set up your bookings" }));
    assert.equal((setup.getByLabelText("Selected field") as HTMLSelectElement).value, "field-b");
    assert.match(setup.getByRole("status").textContent ?? "", /Field B: setup incomplete/);
    fireEvent.change(setup.getByLabelText("Selected field"), { target: { value: "field-a" } });
    assert.match(setup.getByRole("status").textContent ?? "", /Field A: ready to accept bookings/);
    view.rerender(state(true, 4));
    await act(async () =>
      reads[4]!(
        result([
          { resourceId: "field-a", name: "Field A", hasOpeningHours: true, hasPrice: true },
          { resourceId: "field-b", name: "Field B", hasOpeningHours: true, hasPrice: true },
        ]),
      ),
    );
    fireEvent.change(setup.getByLabelText("Selected field"), { target: { value: "field-b" } });
    assert.match(setup.getByRole("status").textContent ?? "", /Field B: ready to accept bookings/);
    fireEvent.click(setup.getByRole("button", { name: "Edit field Field B" }));
    assert.deepEqual(requests.at(-1), { resourceId: "field-b", editor: "field" });

    const publicA = {
      resourceId: "field-a",
      name: "Field A",
      hasOpeningHours: true,
      hasCompleteSlot: true,
      hasPrice: true,
      slotDurationMinutes: 90,
    };
    const archivedA = { ...pricedA, archivedAt: "2026-12-04T07:00:00Z" };

    // Owner arrived first and still saw A active; public arrived after archival.
    view.rerender(state(true, 5, [pricedA]));
    assert.match(setup.getByRole("status").textContent ?? "", /Checking/);
    await act(async () => reads[5]!(result([])));
    assert.match(setup.getByRole("status").textContent ?? "", /Could not check/);
    assert.ok(
      setup.getByRole<HTMLButtonElement>("button", { name: "Add or archive fields" }).disabled,
    );
    fireEvent.click(setup.getByRole("button", { name: "Retry checking setup" }));
    assert.equal(retries, 1);

    // Public arrived first and still advertised A. Owner history knows it was archived.
    view.rerender(state(true, 6, [], true));
    await act(async () => reads[6]!(result([publicA])));
    assert.match(setup.getByRole("status").textContent ?? "", /Checking/);
    view.rerender(state(true, 6, [archivedA]));
    assert.match(setup.getByRole("status").textContent ?? "", /Could not check/);
    assert.ok(
      setup.getByRole<HTMLButtonElement>("button", { name: "Edit field Field A" }).disabled,
    );
    assert.equal(setup.queryByText(/ready to accept bookings/), null);

    // Both responses agree A is archived; permit Add field without advertising A.
    view.rerender(state(true, 7, [archivedA]));
    await act(async () => reads[7]!(result([])));
    assert.equal(setup.getByRole("status").textContent, "1 of 4 steps ready");
    assert.equal(
      setup.getByRole<HTMLButtonElement>("button", { name: "Add or archive fields" }).disabled,
      false,
    );

    // Same resource ID is insufficient when public availability uses the older duration.
    view.rerender(state(true, 8, [{ ...pricedA, slotDurationMinutes: 120 }]));
    await act(async () => reads[8]!(result([publicA])));
    assert.match(setup.getByRole("status").textContent ?? "", /Could not check/);
    assert.equal(setup.queryByText(/ready to accept bookings/), null);

    view.rerender(state(true, 9, [pricedA]));
    await act(async () => rejects[9]!(new Error("Public setup request unavailable")));
    assert.match(setup.getByRole("status").textContent ?? "", /Could not check/);
    fireEvent.click(setup.getByRole("button", { name: "Retry checking setup" }));
    assert.equal(retries, 2);
    view.rerender(state(true, 10, [pricedA]));
    await act(async () => reads[10]!(result([publicA])));
    assert.match(setup.getByRole("status").textContent ?? "", /Field A: ready to accept bookings/);
  } finally {
    cleanup?.();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
