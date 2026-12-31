import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Both Pitch submission origins expose uploads plus URL intake with canonical limits", () => {
  const add = source("packages/frontend/src/pitch/PitchAddPage.tsx");
  const contracts = source("packages/contracts/src/places.ts");
  assert.match(contracts, /PLACE_OWNER_IMAGE_LIMIT = 3;/);
  assert.match(contracts, /PLACE_FAN_PITCH_SUBMISSION_IMAGE_LIMIT = 4;/);
  assert.match(
    add,
    /origin === "OWNER" \? PLACE_OWNER_IMAGE_LIMIT : PLACE_FAN_PITCH_SUBMISSION_IMAGE_LIMIT/,
  );
  assert.match(add, /const visiblePhotos = photos;/);
  assert.doesNotMatch(add, /photos\.filter\(\(photo\) => photo\.kind === "link"\)/);
  assert.match(
    add,
    /<label className="play-field">\s*<span>\{t\("photos"\)\}<\/span>\s*<input/,
  );
  assert.doesNotMatch(
    add,
    /origin === "OWNER" \? \(\s*<label className="play-field">\s*<span>\{t\("photos"\)\}/,
  );
  assert.match(add, /accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(add, /t\("addImageLink"\)/);
  assert.match(add, /\.slice\(0, Math\.max\(0, photoLimit - visiblePhotos\.length\)\)/);
  assert.match(add, /visiblePhotos\.length >= photoLimit \|\|/);
  assert.match(add, /if \(visiblePhotos\.length > photoLimit\)/);
});

test("Pitch Manage uses the same canonical Place gallery for owner and App Admin limits", () => {
  const manage = source("packages/frontend/src/pitch/PitchManagePage.tsx");
  const manager = source("packages/frontend/src/places/PlacePhotoManager.tsx");
  assert.match(source("packages/frontend/src/pitch/PitchPhotoManager.tsx"), /<PlacePhotoManager/);

  assert.match(manage, /<PitchPhotoManager/);
  assert.match(manage, /maxImages=\{management\.verifiedOwnership \? 3 : 6\}/);
  assert.match(manager, /createPlacesApi/);
  assert.match(manager, /addExternalImage/);
  assert.match(manager, /uploadImage/);
  assert.match(manager, /reorderImages/);
  assert.match(manager, /deleteImage/);
});
