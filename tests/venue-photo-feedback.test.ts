import assert from "node:assert/strict";
import test from "node:test";
import { selectVenuePhotoFiles } from "../packages/frontend/src/places/venue-photo-files.js";
import {
  venueError,
  VenueFeedbackError,
} from "../packages/frontend/src/venues/venue-presentation.js";
import { HoomaApiError } from "../packages/frontend/src/http.js";
import type { VenuesText } from "../packages/frontend/src/venues/use-venues-text.js";
const t = ((key: string, options?: { count?: number }) =>
  options?.count ? key + ":" + options.count : key) as VenuesText;
const file = (name: string, type = "image/jpeg", size = 3) =>
  new File([new Uint8Array(size)], name, { type });
test("three valid photos can be selected together and cover order is retained", () => {
  const files = [file("one.jpg"), file("two.png", "image/png"), file("three.webp", "image/webp")];
  assert.deepEqual(selectVenuePhotoFiles(files, 0, 6, t), { selected: files, errors: [] });
});
test("mixed batches retain valid photos and report the exact invalid image and capacity", () => {
  const good = file("good.jpg");
  assert.deepEqual(
    selectVenuePhotoFiles(
      [
        file("bad.pdf", "application/pdf"),
        file("empty.jpg", "image/jpeg", 0),
        good,
        file("extra.jpg"),
      ],
      5,
      6,
      t,
    ),
    {
      selected: [good],
      errors: [
        "bad.pdf: photoFormatError",
        "empty.jpg: photoEmptyError",
        "extra.jpg: placePhotoLimit:6",
      ],
    },
  );
  assert.deepEqual(
    selectVenuePhotoFiles([file("large.jpg", "image/jpeg", 5 * 1024 * 1024 + 1)], 0, 6, t).errors,
    ["large.jpg: photoSizeError"],
  );
});
test("Venue errors retain known public reasons; unexpected server failures remain safe", () => {
  assert.equal(
    venueError(
      new HoomaApiError("Select the existing resource", 409, "VENUE_RESOURCE_EXISTS"),
      t,
      "saveError",
    ),
    "Select the existing resource",
  );
  assert.equal(
    venueError(
      new HoomaApiError("Place photo too large", 413, "PLACE_IMAGE_TOO_LARGE"),
      t,
      "saveError",
    ),
    "photoSizeError",
  );
  assert.equal(
    venueError(
      new HoomaApiError("Validation failed", 400, "VALIDATION_ERROR", [
        { path: ["options", 0, "priceMinor"], message: "Price must be positive" },
      ]),
      t,
      "saveError",
    ),
    "invalid options.0.priceMinor: Price must be positive",
  );
  assert.equal(
    venueError(new HoomaApiError("server internal details", 500, "INTERNAL_ERROR"), t, "saveError"),
    "saveError",
  );
  assert.equal(
    venueError(new VenueFeedbackError("three photos saved; fourth failed"), t, "saveError"),
    "three photos saved; fourth failed",
  );
});
