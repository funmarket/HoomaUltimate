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
