import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL("../" + path, import.meta.url), "utf8");
}

test("Gear Up owner product management consumes the existing management API without a second client or gate", () => {
  const api = source("packages/frontend/src/gear-up/api.ts");
  const page = source("packages/frontend/src/gear-up/GearUpProductManagePage.tsx");
  const photos = source("packages/frontend/src/gear-up/GearUpProductPhotos.tsx");
  const detail = source("packages/frontend/src/gear-up/GearUpShopDetailPage.tsx");
  const router = source("apps/web/src/app/router/HoomaRouter.tsx");

  for (const path of [
    "/manage`",
    "/images/external",
    "/images/upload",
    "/images/order",
    "/images/${encodeURIComponent(imageId)}/delivery",
    "/api/v1/gear-up/settings",
  ]) {
    assert.ok(api.includes(path), `missing managed route ${path}`);
  }
  for (const action of ["feature", "unfeature", "archive", "restore"]) {
    assert.match(api, new RegExp(`productAction\\(placeId, productId, "${action}"\\)`));
  }

  // Ownership is decided by the server; the page only reacts to its refusal.
  assert.match(page, /\[401, 403, 404\]\.includes\(reason\.status\)/);
  assert.match(detail, /getManagedShop\(placeId\)/);
  assert.doesNotMatch(page, /verifiedOwner|submissionOrigin/);

  // Photographs go through the API (Global Media); the client never persists bytes itself.
  assert.match(photos, /GEAR_UP_PRODUCT_IMAGE_MAX_BYTES/);
  assert.match(photos, /api\.uploadImage/);
  assert.match(photos, /api\.reorderImages/);

  // Stale-response guard, visible refresh failure, supported-currency select and a safe price label.
  assert.match(page, /generation\.current/);
  assert.match(page, /could not be refreshed/);
  // Callbacks from an editor opened in an earlier context are ignored; busy state resets per context.
  assert.match(page, /editing\.generation !== generation\.current/);
  assert.match(page, /refreshAfterPhotoChange\(editing\.generation\)/);
  assert.match(page, /setBusyId\(""\);\s*setLoading\(true\)/);
  assert.match(
    source("packages/frontend/src/gear-up/GearUpProductEditor.tsx"),
    /SUPPORTED_CASH_CURRENCIES/,
  );
  assert.match(source("packages/frontend/src/gear-up/presentation.ts"), /catch \{/);

  assert.match(router, /\/athletes\/gear-up\/shops\/:placeId\/manage/);
});
