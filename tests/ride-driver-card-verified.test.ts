import assert from "node:assert/strict";
import test from "node:test";
import { isVerifiedDriver } from "../apps/api/src/modules/rides/drivers/domain/verified-driver.js";

const photo = (slot: "FRONT" | "FACE" | "LEFT") => ({ slot, mediaId: slot });
const ready = {
  displayPolicyAccepted: true,
  displayPhotos: [photo("FACE"), photo("FRONT")],
  phoneConfirmed: true,
};

test("Verified Driver needs a finished card, approved face and car photos and a confirmed number", () => {
  assert.equal(isVerifiedDriver(ready), true);
  assert.equal(isVerifiedDriver({ ...ready, displayPolicyAccepted: false }), false);
  assert.equal(isVerifiedDriver({ ...ready, displayPhotos: [photo("FRONT")] }), false);
  assert.equal(isVerifiedDriver({ ...ready, displayPhotos: [photo("FACE")] }), false);
  assert.equal(isVerifiedDriver({ ...ready, phoneConfirmed: false }), false);
});
