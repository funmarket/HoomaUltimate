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
  assert.match(pitch, /database\.\$transaction/);
  assert.match(pitch, /tx\.pitchAvailabilityWatch\.updateManyAndReturn/);
  assert.match(pitch, /notifier\.writeInTransaction\(tx,/);
  assert.match(pitch, /lockPitchResourceRow/);
  assert.doesNotMatch(
    notifications,
    /pitchResource|pitchAvailabilityWatch|calculatePitchRentalQuote/,
  );
  assert.match(notifications, /tx\.userNotification\.createMany/);
  assert.match(notifications, /skipDuplicates: true/);
  assert.ok(notifications.includes("pitch-slot-available:${watch.watchId}"));
  assert.match(
    main,
    /createPitchSlotReleasedHandler\(database, createPitchAvailabilityWatchNotifier\(\)\)/,
  );
});

test("Pitch API and Worker share one ordered quote-facts projection and mapper", async () => {
  const [projection, database, domain, apiCreate, apiWatch, worker] = await Promise.all([
    read("packages/database/src/pitch-rental-quote-projection.ts"),
    read("packages/database/src/index.ts"),
    read("packages/domain/src/pitch/rental-quote-facts.ts"),
    read("apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-create.repository.ts"),
    read("apps/api/src/modules/pitch/infrastructure/prisma-pitch-availability-watch.repository.ts"),
    read("apps/worker/src/pitch/pitch-slot-released.ts"),
  ]);
  assert.match(database, /pitchRentalQuoteFactsSelect/);
  assert.match(projection, /schedules:[\s\S]*orderBy:[\s\S]*rateRules:[\s\S]*orderBy:/);
  assert.match(domain, /pitchRentalQuoteFactsFromProjection/);
  assert.match(domain, /isCashCurrency\(row\.currency\)/);
  for (const consumer of [apiCreate, apiWatch, worker]) {
    assert.match(consumer, /pitchRentalQuoteFactsSelect/);
    assert.match(consumer, /pitchRentalQuoteFactsFromProjection/);
  }
  assert.doesNotMatch(worker, /Prisma\.validator<Prisma\.PitchResourceSelect/);
});
