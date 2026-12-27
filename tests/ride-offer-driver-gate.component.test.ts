import { openFlowDom } from "./helpers/flow-dom.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";

afterEach(async () => (await import("@testing-library/react")).cleanup());

async function publishRefusedWith(code: string) {
  const { React, rtl } = await openFlowDom((url, init) => {
    if (init?.method === "POST" && url.endsWith("/api/v1/rides/offers"))
      return Response.json({ error: { code, message: "refused" } }, { status: 403 });
    if (url.includes("/auth/session")) return null;
    return { items: [], nextCursor: null };
  });
  window.history.replaceState({ idx: 0 }, "", "/rides/offers/new");
  const { BrowserRouter, useLocation } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { RideOfferCreatePage } =
    await import("../packages/frontend/src/rides/RideOfferCreatePage.tsx");
  const h = React.createElement;
  const Address = () => h("output", null, useLocation().pathname);
  const view = rtl.render(
    h(
      BrowserRouter,
      null,
      h(Address),
      h(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        h(RideOfferCreatePage),
      ),
    ),
  );
  const from = await view.findByLabelText("Where are you leaving from?");
  assert.equal(view.queryByRole("dialog"), null, "nothing stands in the way at the start");
  rtl.fireEvent.change(from, { target: { value: "Lac 2" } });
  rtl.fireEvent.change(view.getByLabelText("Where are you going?"), {
    target: { value: "Stade Olympique" },
  });
  rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
  return { rtl, view, address: () => view.container.querySelector("output")?.textContent };
}

test("publishing without a Driver Card asks to create one, or go home", async () => {
  const { rtl, view, address } = await publishRefusedWith("RIDE_DRIVER_REGISTRATION_INCOMPLETE");
  const popup = await view.findByRole("dialog", { name: "Create your Driver Card" });
  assert.equal(
    rtl.within(popup).getByRole("link", { name: "Create account" }).getAttribute("href"),
    "/profile/driver-card/register",
  );
  assert.equal(rtl.within(popup).queryByRole("button", { name: "Cancel" }), null);
  rtl.fireEvent.click(rtl.within(popup).getByRole("link", { name: "Home" }));
  await rtl.waitFor(() => assert.equal(address(), "/"));
});

test("publishing with an unconfirmed number asks to confirm it", async () => {
  const { rtl, view } = await publishRefusedWith("RIDE_DRIVER_PHONE_REQUIRED");
  const popup = await view.findByRole("dialog", { name: "Confirm your number" });
  assert.ok(rtl.within(popup).getByRole("link", { name: "Confirm your number" }));
  assert.ok(rtl.within(popup).getByRole("link", { name: "Home" }));
});
