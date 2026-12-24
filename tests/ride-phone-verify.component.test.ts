import assert from "node:assert/strict";
import test from "node:test";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.js";

test("a driver sees HOOMA VERIFIED after verifying, and HOOMA's number is never written", async () => {
  const dom = installPitchDom("http://localhost/");
  const React = await dom.installReact();
  const { cleanup, fireEvent, render } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { RidePhoneVerify } = await import("../packages/frontend/src/rides/RidePhoneVerify.tsx");
  const hoomaNumber = "21600000000";
  let phone: string | null = null;
  globalThis.fetch = async (input) =>
    new URL(String(input)).pathname.endsWith("/verification")
      ? jsonResponse({ url: `https://wa.me/${hoomaNumber}?text=HM-TEST`, expiresAt: "" })
      : jsonResponse({ available: true, phone });
  const card = () =>
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RidePhoneVerify, { reason: "driver" }),
    );
  try {
    const view = render(card());
    fireEvent.click(await view.findByRole("button", { name: "Verify with WhatsApp" }));
    await view.findByRole("link", { name: "Open WhatsApp" });
    assert.ok(!view.container.textContent!.includes(hoomaNumber));
    view.unmount();

    phone = "+21622222222";
    const verified = render(card());
    await verified.findByText("HOOMA VERIFIED");
    assert.equal(verified.queryByRole("button"), null);
  } finally {
    cleanup();
    dom.restore();
  }
});
