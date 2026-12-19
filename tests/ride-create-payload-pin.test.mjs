// Stage 0 baseline: pins the request/offer create+update payload assembly of the CURRENT Drive pages
// so the engine extraction cannot change what is sent to the API. Source-level pin; the behavioural
// (rendered, per-shortcut) pin is NOT covered here and is recorded as UNVERIFIED in the Stage 0 report.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const request = await readFile("packages/frontend/src/rides/RideRequestCreatePage.tsx", "utf8");
const offer = await readFile("packages/frontend/src/rides/RideOfferCreatePage.tsx", "utf8");

const keysOf = (source, anchor, closer) => {
  const start = source.indexOf(anchor);
  assert.ok(start >= 0, `anchor not found: ${anchor}`);
  const end = source.indexOf(closer, start);
  return source.slice(start, end);
};

test("request base payload keeps its exact field set", () => {
  const block = keysOf(request, "const baseInput = {", "};");
  for (const key of [
    'context: matchDayRide ? "MATCHDAY" : rideContext',
    "destination: destinationInput(destination)",
    "pickupAreaLabel: pickupAreaLabel.trim()",
    "pickupLocation: pickupSubmission()",
    "desiredDepartureAt: toIsoDateTime(desiredDepartureAt)",
    "passengerCount: Number(passengerCount)",
    "compensationTerms: buildRideRequestCompensationTerms(compensation)",
    "note: note.trim() || null",
    "expiresAt: toIsoDateTime(expiresAt)",
  ]) {
    assert.ok(block.includes(key), `request base payload lost: ${key}`);
  }
});

test("request create adds matchDayLeg, endpointPolicy and audience; update adds audience only when dirty", () => {
  assert.match(request, /matchDayLeg: direction === "TO" \? "TO_GAME" : "OFF_GAME"/);
  assert.match(request, /\.\.\.\(journeyPolicy \? \{ endpointPolicy: journeyPolicy \} : \{\}\)/);
  assert.match(request, /\.\.\.\(audienceDirty/);
  assert.match(request, /satisfies RideRequestUpdateInput/);
  assert.match(request, /satisfies RideRequestCreateInput/);
});

test("shortcut endpoint policy stores only the three endpoint restrictions", () => {
  const block = keysOf(request, "function shortcutEndpointPolicy(", "\n}\n");
  assert.match(block, /hooma-places/);
  assert.match(block, /direction === "FROM" \? "HOOMA_PLACE_PICKUP" : "HOOMA_PLACE_DESTINATION"/);
  assert.match(block, /pick-me-up"\) return "CURRENT_LOCATION_PICKUP"/);
  assert.match(block, /return null;/);
  assert.doesNotMatch(block, /match-day/);
});

test("offer shared payload keeps its exact field set; create adds origin and vehicle review", () => {
  const block = keysOf(offer, "const sharedInput", "};");
  for (const key of [
    "context: rideContext",
    "destination: destinationInput(destination)",
    "originAreaLabel: originAreaLabel.trim()",
    "departureAt: toIsoDateTime(departureAt)",
    "totalSeats: Number(totalSeats)",
    "compensationTerms: buildRideOfferCompensationTerms(compensation)",
    "vehicleMake:",
    "vehicleModel:",
    "vehicleYear:",
    "vehicleColor:",
    "note: note.trim() || null",
    "waypoints: waypointInputsFromDrafts(stops)",
  ]) {
    assert.ok(block.includes(key), `offer shared payload lost: ${key}`);
  }
  assert.match(
    offer,
    /originLocationEdited \? \{ \.\.\.sharedInput, originLocation \} : sharedInput/,
  );
  assert.match(offer, /\{ \.\.\.sharedInput, originLocation, registeredVehicleReviewedAt \}/);
});
