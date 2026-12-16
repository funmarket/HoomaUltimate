import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GearUpFilters, NO_GEAR_UP_FILTERS } from "../packages/frontend/src/gear-up/GearUpFilters";

Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });

test("filter count follows the current discovery mode without clearing shared state", () => {
  const value = { ...NO_GEAR_UP_FILTERS, source: "OWNER" as const, featured: true, city: "Tunis" };
  const render = (mode: "stores" | "products") =>
    renderToStaticMarkup(
      React.createElement(GearUpFilters, {
        value,
        mode,
        cities: [],
        houmas: [],
        nearbyActive: false,
        nearbyPending: false,
        onNearbyToggle: () => {},
        onChange: () => {},
      }),
    );
  assert.match(render("stores"), /Filters \(2\)/);
  assert.match(render("products"), /Filters \(2\)/);
  const sourceOnly = { ...value, featured: false, city: "" };
  const markup = renderToStaticMarkup(
    React.createElement(GearUpFilters, {
      value: sourceOnly,
      mode: "products",
      cities: [],
      houmas: [],
      nearbyActive: false,
      nearbyPending: false,
      onNearbyToggle: () => {},
      onChange: () => {},
    }),
  );
  assert.doesNotMatch(markup, /Filters \(1\)/);
  assert.equal(value.source, "OWNER");
});

test("Gear Up language switching preserves filter values and translates discoverable controls", async () => {
  const ui = await import("@hooma/ui");
  const value = {
    ...NO_GEAR_UP_FILTERS,
    source: "OWNER" as const,
    city: "Tunis",
    sport: "FOOTBALL" as const,
  };
  const render = () =>
    renderToStaticMarkup(
      React.createElement(GearUpFilters, {
        value,
        mode: "stores",
        cities: ["Tunis"],
        houmas: [],
        nearbyActive: false,
        nearbyPending: false,
        onNearbyToggle: () => {},
        onChange: () => {},
      }),
    );

  await ui.setInterfaceProduct("athletes");
  try {
    const english = render();
    assert.match(english, /Search stores/);
    assert.match(english, /value="FOOTBALL" selected="">Football</);
    await ui.changeInterfaceLanguage("ar", { explicit: false });
    const arabic = render();
    assert.match(arabic, /دوّر على محلات/);
    assert.match(arabic, /value="FOOTBALL" selected="">كرة القدم</);
    assert.match(arabic, /فلاتر \(2\)/);
    assert.deepEqual(value, {
      ...NO_GEAR_UP_FILTERS,
      source: "OWNER",
      city: "Tunis",
      sport: "FOOTBALL",
    });
  } finally {
    await ui.changeInterfaceLanguage("en", { explicit: false });
    await ui.setInterfaceProduct(null);
  }
});
