import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Pitch owns watch eligibility and lifecycle while Notifications only persists delivery", async () => {
  const [pitch, notifications, main] = await Promise.all([
    read("apps/worker/src/pitch/pitch-slot-released.ts"),
    read("apps/worker/src/notifications/pitch-availability-watch-notifier.ts"),
    read("apps/worker/src/main.ts"),
  ]);
  assert.match(pitch, /calculatePitchRentalQuote/);
  assert.match(pitch, /pitchAvailabilityWatch\.updateMany/);
  assert.match(pitch, /lockPitchResourceRow/);
  assert.doesNotMatch(
    notifications,
    /pitchResource|pitchAvailabilityWatch|calculatePitchRentalQuote/,
  );
  assert.match(notifications, /tx\.userNotification\.upsert/);
  assert.match(
    main,
    /createPitchSlotReleasedHandler\(database, createPitchAvailabilityWatchNotifier\(\)\)/,
  );
});
