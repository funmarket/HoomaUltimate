// Drive engine ownership pin: the request/offer wire payloads and shortcut rules are owned by their
// modules, not assembled inline in the pages. The exact bodies are pinned by the rendered tests in
// ride-request-journey, ride-offer-shortcut and ride-offer-origin-edit.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const rides = "packages/frontend/src/rides/";
const read = (name) => readFile(`${rides}${name}`, "utf8");
const [requestPayload, offerPayload, specs, requestPage, requestDraft, offerPage] =
  await Promise.all([
    read("ride-request-payload.ts"),
    read("ride-offer-payload.ts"),
    read("shortcut-specs.ts"),
    read("RideRequestCreatePage.tsx"),
    read("use-ride-request-draft.ts"),
    read("RideOfferCreatePage.tsx"),
  ]);

test("request and offer payload builders live in their payload modules", () => {
  assert.match(requestPayload, /export function buildRideRequestCreateInput/);
  assert.match(requestPayload, /export function buildRideRequestUpdateInput/);
  assert.match(requestPayload, /satisfies RideRequestCreateInput/);
  assert.match(requestPayload, /satisfies RideRequestUpdateInput/);
  assert.match(offerPayload, /export function buildRideOfferCreateInput/);
  assert.match(offerPayload, /export function buildRideOfferUpdateInput/);
  assert.doesNotMatch(offerPayload, /matchDayLeg:/, "offers never carry a Match Day leg");
});

test("pages call the builders and do not assemble the wire payload inline", () => {
  assert.match(requestDraft, /buildRideRequestCreateInput\(/);
  assert.match(requestDraft, /buildRideRequestUpdateInput\(/);
  for (const source of [requestPage, requestDraft]) {
    assert.doesNotMatch(source, /satisfies RideRequest(Create|Update)Input/);
    assert.doesNotMatch(source, /compensationTerms:/);
  }
  assert.match(offerPage, /buildRideOfferCreateInput\(/);
  assert.match(offerPage, /buildRideOfferUpdateInput\(/);
  assert.doesNotMatch(offerPage, /compensationTerms:/);
});

test("shortcut endpoint policy has one owner and stores only the three endpoint restrictions", () => {
  const start = specs.indexOf("export function shortcutEndpointPolicy(");
  assert.ok(start >= 0);
  const block = specs.slice(start);
  assert.match(block, /direction === "FROM" \? "HOOMA_PLACE_PICKUP" : "HOOMA_PLACE_DESTINATION"/);
  assert.match(block, /pick-me-up"\) return "CURRENT_LOCATION_PICKUP"/);
  assert.match(block, /return null;/);
  assert.doesNotMatch(block, /match-day/);
  assert.doesNotMatch(requestDraft, /function shortcutEndpointPolicy/);
});

test("shortcut query parsing has one owner shared by both pages", () => {
  assert.match(specs, /export function readShortcut/);
  assert.match(requestDraft, /readShortcut\(REQUEST_SHORTCUT_COPY\)/);
  assert.match(offerPage, /readShortcut\(OFFER_SHORTCUT_COPY\)/);
  assert.doesNotMatch(offerPage, /function shortcutFromQuery/);
});
