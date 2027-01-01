import { equal } from "node:assert/strict";
import { test } from "node:test";
import {
  placeSubmissionSchema,
  placeSuggestionSchema,
  venuePlaceSuggestionSchema,
} from "../packages/contracts/src/places.js";
const gallery = Array.from({ length: 6 }, (_, i) => `https://example.test/photo-${i}.webp`);
const metadata = {
  name: "Court",
  address: "Fixture street",
  submissionOrigin: "OWNER",
  phone: "+21622123456",
  imageUrls: gallery,
};
test("six photo links are allowed only by the dedicated venue submission contract", () => {
  equal(placeSuggestionSchema.safeParse(metadata).success, false);
  equal(
    placeSuggestionSchema.safeParse({ ...metadata, imageUrls: gallery.slice(0, 4) }).success,
    true,
  );
  equal(
    placeSuggestionSchema.safeParse({
      ...metadata,
      intent: "VENUES",
      imageUrls: gallery.slice(0, 4),
    }).success,
    false,
  );
  equal(venuePlaceSuggestionSchema.safeParse({ ...metadata, intent: "VENUES" }).success, true);
  equal(placeSubmissionSchema.safeParse({ ...metadata, intent: "VENUES" }).success, true);
  equal(
    placeSubmissionSchema.safeParse({
      ...metadata,
      intent: "VENUES",
      imageUrls: [...gallery, "https://example.test/seventh.webp"],
    }).success,
    false,
  );
});
