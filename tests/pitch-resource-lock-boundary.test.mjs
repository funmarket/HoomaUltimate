import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("API and Worker use the single Pitch-owned resource row-lock persistence helper", async () => {
  const [
    lock,
    databaseIndex,
    apiLock,
    bookingCreate,
    bookingReceipt,
    lifecycle,
    watch,
    expiry,
    released,
  ] = await Promise.all([
    read("packages/database/src/pitch-resource-lock.ts"),
    read("packages/database/src/index.ts"),
    read("apps/api/src/modules/pitch/infrastructure/pitch-resource-lock.persistence.ts"),
    read("apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-create.repository.ts"),
    read("apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-receipt.repository.ts"),
    read("apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-lifecycle.repository.ts"),
    read("apps/api/src/modules/pitch/infrastructure/prisma-pitch-availability-watch.repository.ts"),
    read("apps/worker/src/pitch/pitch-booking-close.ts"),
    read("apps/worker/src/pitch/pitch-slot-released.ts"),
  ]);
  assert.match(lock, /SELECT "id", "pitchCapabilityId", "archivedAt"[\s\S]*FOR UPDATE/);
  assert.match(
    databaseIndex,
    /export \{ lockPitchResourceRow \} from "\.\/pitch-resource-lock\.js"/,
  );
  assert.match(apiLock, /lockPitchResourceRow\(tx, resourceId, pitchCapabilityId\)/);
  assert.match(lock, /WHERE "id" = \$\{resourceId\}[\s\S]*\$\{capabilityFilter\}[\s\S]*FOR UPDATE/);
  assert.match(lock, /AND "pitchCapabilityId" = \$\{expectedPitchCapabilityId\}/);
  for (const consumer of [bookingCreate, bookingReceipt, lifecycle, watch, expiry, released]) {
    assert.match(consumer, /lockPitchResourceRow\(tx,/);
    assert.doesNotMatch(consumer, /FROM "PitchResource"[\s\S]{0,120}FOR UPDATE/);
  }
});
