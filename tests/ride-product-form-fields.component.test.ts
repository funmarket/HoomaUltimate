import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { RideProductDraft } from "../packages/frontend/src/rides/ride-product-draft";

test("R08 fields keep split gas per seat, stage the vehicle photo, and preserve a saved request audience", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides",
  });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
  };
  const previous = [...Object.keys(globals), "React"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { RideProductFormFields } =
    await import("../packages/frontend/src/rides/RideProductFormFields");
  const { newRideProductDraft } = await import("../packages/frontend/src/rides/ride-product-draft");
  const originalFetch = globalThis.fetch;
  const transport = { baseUrl: "http://api.test" };
  let draft = newRideProductDraft("SPLIT_GAS", "OFFER");
  let photo: File | null = null;
  let unavailable = true;
  let memberReads = 0;

  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname !== "/api/public/v1/auth/session")
      return Response.json({ placementId: "RIDE_TOP", enabled: false, slides: [] });
    memberReads++;
    if (unavailable) {
      return Response.json(
        { error: { code: "UNAVAILABLE", message: "Membership service unavailable" } },
        { status: 503 },
      );
    }
    return Response.json({
      communities: [{ id: "hooma-1", name: "North HOOMA", slug: "north", role: "MEMBER" }],
    });
  };
  let update: (() => void) | undefined;
  function page() {
    return React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(RideProductFormFields, {
        draft,
        onChange(value: RideProductDraft) {
          draft = value;
          update?.();
        },
        photo,
        onPhotoChange(value) {
          photo = value;
          update?.();
        },
      }),
    );
  }

  try {
    const view = render(page());
    update = () => view.rerender(page());
    assert.ok(view.getByLabelText("Origin area"));
    assert.ok(view.getByRole("button", { name: "Choose exact driver origin" }));
    assert.equal(view.queryByRole("button", { name: "Free ride" }), null);
    assert.equal(view.queryByLabelText("Charge"), null);
    fireEvent.change(view.getByLabelText("Contribution per seat"), { target: { value: "4.125" } });
    fireEvent.change(view.getByLabelText("Currency"), { target: { value: "TND" } });
    assert.deepEqual(draft.compensation, {
      kind: "SPLIT_GAS",
      basis: "PER_SEAT",
      amount: "4.125",
      currency: "TND",
    });
    fireEvent.click(view.getByRole("button", { name: "Add waypoint" }));
    fireEvent.change(view.getByLabelText("Waypoint 1 area"), { target: { value: "Tunis Centre" } });
    assert.deepEqual(draft.waypoints, [{ areaLabel: "Tunis Centre", sequence: 0 }]);
    fireEvent.click(view.getByRole("button", { name: "Remove waypoint 1" }));
    assert.deepEqual(draft.waypoints, []);

    const image = new dom.window.File(["test"], "test.png", { type: "image/png" });
    fireEvent.change(view.getByLabelText("Optional vehicle photo"), { target: { files: [image] } });
    assert.equal(photo, image);
    assert.ok(view.getByText("test.png selected"));
    fireEvent.click(view.getByRole("button", { name: "Remove selected photo" }));
    assert.equal(photo, null);

    draft = {
      ...newRideProductDraft("REQUEST_RIDE", "REQUEST"),
      audience: null,
      audienceLabel: "Previously saved HOOMA",
    };
    update();
    assert.ok(view.getByLabelText("Pickup area"));
    assert.ok(view.getByLabelText("Request expires"));
    assert.equal(view.queryByLabelText("Optional vehicle photo"), null);
    assert.ok(view.getByText("Previously saved HOOMA"));
    await view.findByText("Membership service unavailable");
    assert.equal(
      (view.getByRole("radio", { name: "One of my HOOMAs" }) as HTMLInputElement).disabled,
      true,
    );
    assert.equal(draft.audience, null);
    unavailable = false;
    fireEvent.click(view.getByRole("button", { name: "Retry loading HOOMAs" }));
    await waitFor(() =>
      assert.equal(
        (view.getByRole("radio", { name: "One of my HOOMAs" }) as HTMLInputElement).disabled,
        false,
      ),
    );
    assert.equal(draft.audience, null);
    assert.equal(memberReads, 2);
    fireEvent.click(view.getByRole("radio", { name: "One of my HOOMAs" }));
    assert.equal((view.getByLabelText("Choose one HOOMA") as HTMLSelectElement).value, "hooma-1");
    assert.deepEqual(draft.audience, {
      scope: "COMMUNITY",
      selection: "ONE",
      communityId: "hooma-1",
    });
    fireEvent.click(view.getByRole("radio", { name: "All my HOOMAs" }));
    assert.deepEqual(draft.audience, { scope: "COMMUNITY", selection: "ALL_CURRENT" });
    fireEvent.click(view.getByRole("radio", { name: "Everyone" }));
    assert.deepEqual(draft.audience, { scope: "GLOBAL" });
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
