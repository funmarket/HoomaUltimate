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
    const { act, render, waitFor, cleanup: unmount } = await import("@testing-library/react");
    cleanup = unmount;
    const { PitchBookingSetup } =
      await import("../packages/frontend/src/pitch/PitchBookingSetup.js");
    const reads: Array<(pitch: PublicPitch) => void> = [];
    const api = {
      get: () => new Promise<PublicPitch>((resolve) => reads.push(resolve)),
    } as unknown as PitchApi;
    function state(locationReady: boolean, revision: number) {
      return React.createElement(PitchBookingSetup, {
        api,
        placeId: "venue-a",
        locationReady,
        revision,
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
          { resourceId: "field-a", name: "Field A", hasOpeningHours: true, hasPrice: true },
          { resourceId: "field-b", name: "Field B", hasOpeningHours: false, hasPrice: false },
        ]),
      ),
    );
    await act(async () => reads[1]!(result([])));
    await waitFor(() => assert.equal(view.getByRole("status").textContent, "2 of 4 steps ready"));
    assert.equal(view.getAllByText(/1 of 2 fields configured/).length, 2);
    assert.equal(
      view.getByRole("link", { name: "Rentable fields" }).getAttribute("href"),
      "#pitch-rentable-fields",
    );
  } finally {
    cleanup?.();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
