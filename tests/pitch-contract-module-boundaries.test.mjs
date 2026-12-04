import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const pitchRoot = new URL("../packages/contracts/src/pitch/", import.meta.url);

test("Pitch contract families have one modular definition and a compatibility barrel", async () => {
  const barrel = await readFile(
    new URL("../packages/contracts/src/pitch.ts", import.meta.url),
    "utf8",
  );
  const expectedModules = [
    "profile.ts",
    "resources.ts",
    "schedules.ts",
    "pricing.ts",
    "availability.ts",
    "availability-feed.ts",
    "bookings.ts",
    "calendar.ts",
    "watches.ts",
    "events.ts",
  ];
  const files = await readdir(pitchRoot);
  assert.deepEqual(files.sort(), expectedModules.sort());
  assert.match(barrel, /export \* from "\.\/pitch\/profile\.js"/);
  assert.match(barrel, /export \* from "\.\/pitch\/bookings\.js"/);
  assert.doesNotMatch(barrel, /export const pitch\w+Schema\s*=/);

  const modules = await Promise.all(
    files.map((file) => readFile(new URL(file, pitchRoot), "utf8")),
  );
  const allSources = modules.join("\n");
  for (const schemaName of [
    "pitchApplicationSchema",
    "pitchResourceCreateSchema",
    "pitchResourceScheduleReplaceSchema",
    "pitchRateRuleSetSchema",
    "pitchAvailabilitySearchQuerySchema",
    "pitchPublicAvailabilitySchema",
    "pitchBookingCreateSchema",
    "pitchOwnerCalendarDaySchema",
    "pitchAvailabilityWatchCreateSchema",
    "pitchSlotReleasedEventSchema",
  ]) {
    assert.equal(
      [...allSources.matchAll(new RegExp(`export const ${schemaName}\\s*=`, "g"))].length,
      1,
    );
  }
});
