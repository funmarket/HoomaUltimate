import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom";

const bo = {
  username: "bo",
  displayName: "Bo Brave",
  photoUrl: null,
  sports: ["RUNNING"],
  disciplines: ["Sprint"],
  city: "Tunis",
  country: "TN",
  level: "COMPETITIVE",
  openToOpportunities: true,
};

async function open(address: string, items: unknown[] = [bo]) {
  const urls: string[] = [];
  const { React, rtl } = await openFlowDom((url) => {
    urls.push(url);
    return { items, nextCursor: null };
  });
  const { RoutedFrontendProvider } = await import("./helpers/routed-frontend");
  const { AthletesPage } = await import("../packages/frontend/src/athletes/AthletesPages.js");
  const view = rtl.render(
    React.createElement(
      RoutedFrontendProvider,
      {
        initialEntries: [address],
        transport: {
          baseUrl: "",
          authenticationHref: (to: string) => `/signin?returnTo=${encodeURIComponent(to)}`,
        },
      },
      React.createElement(AthletesPage, { onCreateCommunity: () => {} }),
    ),
  );
  return { view, rtl, urls };
}

test("Athletes opens on published athletes, without reading communities", async () => {
  const { view, rtl, urls } = await open("/athletes");
  const row = await view.findByRole("link", { name: /Bo Brave/ });
  assert.equal(row.getAttribute("href"), "/arena/athletes/bo");
  assert.match(row.textContent!, /Running · Sprint.*Tunis, Tunisia · Competitive/);
  assert.match(row.textContent!, /Open to opportunities/);
  assert.deepEqual(
    [...view.getByRole("navigation").querySelectorAll("a")].map((one) => one.textContent),
    ["Athletes", "Venues & Classes", "Communities", "Gear Up"],
  );
  assert.equal(
    view.getByRole("link", { name: "My Passport ›" }).getAttribute("href"),
    "/signin?returnTo=%2Fathletes",
  );
  assert.ok(!view.queryByRole("button", { name: /Create community/ }));
  assert.ok(!urls.some((url) => /\/api\/(public\/)?v1\/athletes(\?|$)/.test(url)));
  rtl.cleanup();
});

test("choosing a sport, a country and opportunities narrows the list on the server", async () => {
  const { view, rtl, urls } = await open("/athletes");
  await view.findByRole("link", { name: /Bo Brave/ });
  rtl.fireEvent.change(view.getByRole("combobox", { name: "Sport" }), {
    target: { value: "RUNNING" },
  });
  rtl.fireEvent.change(view.getByRole("combobox", { name: "Country" }), {
    target: { value: "TN" },
  });
  rtl.fireEvent.click(view.getByRole("button", { name: "Open to opportunities" }));
  rtl.fireEvent.change(view.getByRole("searchbox"), { target: { value: " car " } });
  await rtl.waitFor(() =>
    assert.equal(
      urls.at(-1),
      "/api/public/v1/arena/passports?q=car&sport=RUNNING&country=TN&open=true",
    ),
  );
  rtl.cleanup();
});

test("an empty list says so instead of showing nothing", async () => {
  const { view, rtl } = await open("/athletes", []);
  await view.findByText("No athlete has published a Passport yet. Be the first.");
  rtl.cleanup();
});
