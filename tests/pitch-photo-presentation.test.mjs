import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("By Owner Add Pitch exposes upload plus URL intake capped at three", () => {
  const add = source("packages/frontend/src/pitch/PitchAddPage.tsx");
  assert.match(add, /const photoLimit = origin === "OWNER" \? 3 : 4/);
  assert.match(
    add,
    /origin === "OWNER" \? photos : photos\.filter\(\(photo\) => photo\.kind === "link"\)/,
  );
  assert.match(
    add,
    /origin === "OWNER" \? \(\s*<label className="play-field">\s*<span>\{t\("photos"\)\}<\/span>\s*<input/,
  );
  assert.match(add, /accept="image\/jpeg,image\/png,image\/webp"/);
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
