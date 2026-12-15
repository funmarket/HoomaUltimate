import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

test("Ride and visibility sections load and retry independently without replacing a vehicle draft", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    File: dom.window.File,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { RideDriverVehicleEditor } =
    await import("../apps/web/src/profile/RideDriverVehicleEditor.js");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { status: 200 });

  const vehicle = {
    make: "Dacia",
    model: "Logan",
    year: 2020,
    color: "White",
    photoMediaId: null,
    photoUrl: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const registration = {
    profile: vehicle,
    photos: [],
    registrationCountry: null,
    registrationPlate: null,
    safetyVersion: null,
    safetyAcceptedAt: null,
    complete: false,
  };
  const visibility = {
    showDriverStatusOnPublicProfile: false,
    showDriverVehicleOnPublicProfile: true,
    showPitchOwnershipOnPublicProfile: true,
  };
  const savedVisibility: unknown[] = [];
  const profileApiBase = {
    updateVisibility: async (value: Partial<typeof visibility>) => {
      savedVisibility.push(value);
      return { ...visibility, ...value };
    },
  };
  const rideApiBase = {
    saveDriverProfile: async () => vehicle,
    uploadDriverProfilePhoto: async () => vehicle,
    deleteDriverProfile: async () => undefined,
    deleteDriverProfilePhoto: async () => undefined,
  };

  try {
    let rideCalls = 0;
    const rideApi = {
      ...rideApiBase,
      getDriverRegistration: async () => {
        rideCalls += 1;
        if (rideCalls === 1) throw new Error("Ride service unavailable");
        return registration;
      },
    };
    const profileApi = { ...profileApiBase, visibility: async () => visibility };
    const first = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(RideDriverVehicleEditor, {
          rideApi: rideApi as never,
          profileApi: profileApi as never,
        }),
      ),
    );
    await first.findByLabelText("Show my Ride Driver status");
    await first.findByText(/Ride details could not be loaded/);
    fireEvent.change(first.getByLabelText("Vehicle make"), {
      target: { value: "Unsaved vehicle draft" },
    });
    fireEvent.click(first.getByRole("button", { name: "Retry Ride details" }));
    await waitFor(() =>
      assert.equal(
        (first.getByLabelText("Vehicle make") as HTMLInputElement).value,
        "Unsaved vehicle draft",
      ),
    );
    assert.equal(rideCalls, 2);
    fireEvent.click(first.getByLabelText("Show my Ride Driver status"));
    await first.findByText("Public Profile visibility saved.");
    assert.deepEqual(savedVisibility, [
      {
        showDriverStatusOnPublicProfile: true,
        showDriverVehicleOnPublicProfile: true,
      },
    ]);
    cleanup();

    let visibilityCalls = 0;
    const secondProfileApi = {
      ...profileApiBase,
      visibility: async () => {
        visibilityCalls += 1;
        if (visibilityCalls === 1) throw new Error("Identity service unavailable");
        return visibility;
      },
    };
    const second = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(RideDriverVehicleEditor, {
          rideApi: {
            ...rideApiBase,
            getDriverRegistration: async () => registration,
          } as never,
          profileApi: secondProfileApi as never,
        }),
      ),
    );
    await second.findByText(/Profile visibility could not be loaded/);
    fireEvent.change(await second.findByLabelText("Vehicle make"), {
      target: { value: "Another unsaved draft" },
    });
    fireEvent.click(second.getByRole("button", { name: "Retry visibility settings" }));
    await second.findByLabelText("Show my Ride Driver status");
    await waitFor(() =>
      assert.equal(
        (second.getByLabelText("Vehicle make") as HTMLInputElement).value,
        "Another unsaved draft",
      ),
    );
    assert.equal(visibilityCalls, 2);
    cleanup();

    const empty = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(RideDriverVehicleEditor, {
          rideApi: {
            ...rideApiBase,
            getDriverRegistration: async () => ({ ...registration, profile: null }),
          } as never,
          profileApi: { ...profileApiBase, visibility: async () => visibility } as never,
        }),
      ),
    );
    await empty.findByText("0/6 saved");
    assert.equal(
      empty
        .getByText("Vehicle details", { exact: true, selector: "li" })
        .getAttribute("aria-current"),
      "step",
    );
    const photoActions = empty.getAllByRole("button", { name: /^Add / });
    assert.equal(photoActions.length, 6);
    assert.ok(photoActions.every((button) => (button as HTMLButtonElement).disabled));
    assert.ok(empty.getByText(/Enter a vehicle make and model above/));
    fireEvent.change(empty.getByLabelText("Vehicle make"), { target: { value: "Dacia" } });
    fireEvent.change(empty.getByLabelText("Vehicle model"), { target: { value: "Logan" } });
    assert.ok(photoActions.every((button) => !(button as HTMLButtonElement).disabled));
    const required = empty.getByRole("region", { name: "Required photos" });
    assert.equal(
      required.querySelectorAll('img[src^="/brand/profile/D0"], img[src^="/brand/profile/D10"]')
        .length,
      6,
    );
    assert.equal(required.querySelectorAll('input[type="file"]').length, 0);
    fireEvent.click(photoActions[0]!);
    const camera = empty.getByRole("dialog", { name: "Face photo" });
    assert.equal(camera.querySelectorAll('input[type="file"]').length, 0);
    await empty.findByText(/Direct camera capture is unavailable/);
    assert.ok(empty.getByText(/Open HOOMA in your phone’s browser/));
    fireEvent.click(empty.getByRole("button", { name: "Cancel", exact: true }));
    assert.equal(empty.queryByRole("dialog"), null);
    assert.equal((empty.getByLabelText("Vehicle make") as HTMLInputElement).value, "Dacia");

    Object.assign(dom.window.HTMLDialogElement.prototype, {
      showModal(this: HTMLDialogElement) {
        this.open = true;
      },
      close(this: HTMLDialogElement) {
        this.open = false;
      },
    });
    let resolveCamera!: (value: MediaStream) => void;
    let stops = 0;
    const cameraRequests: MediaStreamConstraints[] = [];
    Object.defineProperty(dom.window.navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: (options: MediaStreamConstraints) => {
          cameraRequests.push(options);
          return new Promise<MediaStream>((resolve) => {
            resolveCamera = resolve;
          });
        },
      },
    });
    for (const [slot, facingMode] of [
      ["Face photo", "user"],
      ["Front photo", "environment"],
    ]) {
      fireEvent.click(empty.getByRole("button", { name: `Add ${slot}`, exact: true }));
      await waitFor(() => assert.equal(cameraRequests.length, facingMode === "user" ? 1 : 2));
      assert.deepEqual(cameraRequests.at(-1)?.audio, false);
      assert.deepEqual((cameraRequests.at(-1)?.video as MediaTrackConstraints).facingMode, {
        ideal: facingMode,
      });
      fireEvent.click(empty.getByRole("button", { name: "Cancel", exact: true }));
      const previousStops = stops;
      resolveCamera({
        getTracks: () => [
          {
            stop: () => {
              stops += 1;
            },
          },
        ],
      } as unknown as MediaStream);
      await waitFor(() => assert.equal(stops, previousStops + 1));
      assert.equal(empty.queryByRole("dialog"), null);
    }
    assert.ok(empty.getByText("Registration preview"));
    assert.equal(empty.queryByText("Verified driver"), null);
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});
