import assert from "node:assert/strict";
import test from "node:test";
import {
  destinationFormState,
  destinationInput,
} from "../packages/frontend/src/rides/ride-view-model.ts";

test("custom Ride destination restores and submits a confirmed location", () => {
  const state = destinationFormState(
    { type: "CUSTOM", label: "Tunis" },
    { latitude: 0, longitude: 0 },
  );
  assert.deepEqual(destinationInput(state), {
    type: "CUSTOM",
    customDestinationLabel: "Tunis",
    latitude: 0,
    longitude: 0,
  });
});

test("Place destinations never include a stale custom coordinate", () => {
  const state = {
    ...destinationFormState({ type: "CUSTOM", label: "Tunis" }, { latitude: 36, longitude: 10 }),
    type: "PLACE" as const,
    placeId: "place-1",
  };
  assert.deepEqual(destinationInput(state), { type: "PLACE", placeId: "place-1" });
});

test("Event destinations never include a stale custom coordinate", () => {
  const state = {
    ...destinationFormState({ type: "CUSTOM", label: "Tunis" }, { latitude: 36, longitude: 10 }),
    type: "EVENT" as const,
    eventId: "event-1",
  };
  assert.deepEqual(destinationInput(state), { type: "EVENT", eventId: "event-1" });
});
