import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newRideProductDraft } from "../packages/frontend/src/rides/ride-product-draft";

test("Ride review uses the edited custom label, not the previous readback label", async () => {
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { RideProductReview } = await import("../packages/frontend/src/rides/RideProductReview");
  const draft = newRideProductDraft("ON_MY_WAY", "OFFER");
  draft.destination = {
    ...draft.destination,
    selectionLabel: "Old terminal",
    customDestinationLabel: "Updated terminal",
  };
  const result = renderToStaticMarkup(
    React.createElement(RideProductReview, { draft, photo: null }),
  );
  assert.match(result, /<dt>Destination<\/dt><dd>Updated terminal<\/dd>/);
  assert.doesNotMatch(result, /Old terminal/);
});
