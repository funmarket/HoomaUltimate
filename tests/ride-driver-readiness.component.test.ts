import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/flow-dom.js";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.js";

test("a driver is sent to the Driver Card until it is finished and the number confirmed", async () => {
  const dom = installPitchDom("http://localhost/");
  const React = await dom.installReact();
  const { cleanup, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { RideDriverReadiness } =
    await import("../packages/frontend/src/rides/RideDriverReadiness.tsx");
  let complete = false;
  let phone: string | null = null;
  let reads = 0;
  globalThis.fetch = async (input) => {
    reads++;
    return new URL(String(input)).pathname.endsWith("/me/phone")
      ? jsonResponse({ available: true, phone })
      : jsonResponse({ complete });
  };
  const screen = () =>
    render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(MemoryRouter, null, React.createElement(RideDriverReadiness)),
      ),
    );
  try {
    const none = screen();
    const link = await none.findByRole("link", { name: "Create your Driver Card" });
    assert.equal(link.getAttribute("href"), "/profile/driver-card/register");
    none.unmount();

    complete = true;
    const unconfirmed = screen();
    await unconfirmed.findByRole("link", { name: "Confirm your number" });
    unconfirmed.unmount();

    phone = "+21622222222";
    reads = 0;
    const ready = screen();
    await waitFor(() => assert.equal(reads, 2));
    assert.equal(ready.container.textContent, "");
  } finally {
    cleanup();
    dom.restore();
  }
});

test("starting a drive offer without a Driver Card opens a popup that leads to it", async () => {
  const dom = installPitchDom("http://localhost/");
  const React = await dom.installReact();
  const { cleanup, fireEvent, render, within } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { RideDriverReadiness } =
    await import("../packages/frontend/src/rides/RideDriverReadiness.tsx");
  globalThis.fetch = async (input) =>
    new URL(String(input)).pathname.endsWith("/me/phone")
      ? jsonResponse({ available: true, phone: null })
      : jsonResponse({ complete: false });
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(RideDriverReadiness, { popup: true }),
        ),
      ),
    );
    const popup = await view.findByRole("dialog", { name: "Create your Driver Card" });
    assert.equal(
      within(popup).getByRole("link", { name: "Create your Driver Card" }).getAttribute("href"),
      "/profile/driver-card/register",
    );
    fireEvent.click(within(popup).getByRole("button", { name: "Cancel" }));
    assert.equal(view.queryByRole("dialog"), null);
    assert.ok(view.getByRole("link", { name: "Create your Driver Card" }), "the card stays");
  } finally {
    cleanup();
    dom.restore();
  }
});
