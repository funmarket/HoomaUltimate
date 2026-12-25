import assert from "node:assert/strict";
import test from "node:test";
import { driverCardPhotos } from "../apps/api/src/modules/rides/drivers/domain/card-photos.js";
import { completionRate } from "../apps/api/src/modules/rides/drivers/domain/completion-rate.js";

const photo = (slot: string, approved?: string) => ({
  slot,
  mediaId: `own-${slot}`,
  display: approved ? { mediaId: approved } : null,
});

test("the card shows the driver's own selfie and front photo without an approved copy", () => {
  assert.deepEqual(
    driverCardPhotos([photo("FACE"), photo("FRONT"), photo("LEFT"), photo("PLATE")]),
    [
      { slot: "FACE", mediaId: "own-FACE", approved: false },
      { slot: "FRONT", mediaId: "own-FRONT", approved: false },
    ],
  );
});

test("an approved copy replaces the original, and other sides need one", () => {
  assert.deepEqual(driverCardPhotos([photo("FACE", "copy-1"), photo("LEFT", "copy-2")]), [
    { slot: "FACE", mediaId: "copy-1", approved: true },
    { slot: "LEFT", mediaId: "copy-2", approved: true },
  ]);
});

test("the plate photo is never a card photo", () => {
  assert.deepEqual(driverCardPhotos([photo("PLATE", "copy-3")]), []);
});

test("completion rate counts completed rides against rides the driver cancelled", () => {
  assert.equal(completionRate(49, 1), 98);
  assert.equal(completionRate(2, 1), 67);
  assert.equal(completionRate(0, 3), 0);
});

test("completion rate is unknown before any ride has ended either way", () => {
  assert.equal(completionRate(0, 0), null);
});
