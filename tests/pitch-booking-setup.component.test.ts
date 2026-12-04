import assert from "node:assert/strict";
import test from "node:test";
import type { PublicPitch } from "@hooma/contracts/pitch";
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
    const api = {
      get: () => new Promise<PublicPitch>((resolve) => reads.push(resolve)),
    } as unknown as PitchApi;
    const requests: unknown[] = [];
    function state(locationReady: boolean, revision: number) {
      return React.createElement(PitchBookingSetup, {
        api,
        placeId: "venue-a",
        locationReady,
        revision,
        managedResources: { status: "ready", items: [] },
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
  } finally {
    cleanup?.();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
