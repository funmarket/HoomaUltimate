import assert from "node:assert/strict";
import test from "node:test";
import {
  pitchResourceCreateSchema,
  pitchResourceUpdateSchema,
} from "../packages/contracts/src/pitch.ts";

test("Pitch resources accept canonical football format and bounded operational properties", () => {
  assert.deepEqual(
    pitchResourceCreateSchema.parse({
      name: "North Field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      floodlit: true,
      slotDurationMinutes: 60,
    }),
    {
      name: "North Field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      floodlit: true,
      slotDurationMinutes: 60,
    },
  );
  assert.equal(pitchResourceUpdateSchema.safeParse({ environment: "COVERED" }).success, true);
});

test("Pitch resources reject empty names, unsupported values, bad slot duration, and empty patches", () => {
  for (const input of [
    { name: " ", format: "FIVE_V_FIVE", surfaceType: "ARTIFICIAL_TURF", environment: "OUTDOOR" },
    {
      name: "North",
      format: "TWELVE_V_TWELVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
    },
    { name: "North", format: "FIVE_V_FIVE", surfaceType: "SAND", environment: "OUTDOOR" },
    {
      name: "North",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 0,
    },
    {
      name: "North",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 1441,
    },
  ]) {
    assert.equal(pitchResourceCreateSchema.safeParse(input).success, false);
  }
  assert.equal(pitchResourceUpdateSchema.safeParse({}).success, false);
});
