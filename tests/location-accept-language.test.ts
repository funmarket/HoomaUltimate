import assert from "node:assert/strict";
import test from "node:test";
import { acceptedLanguages } from "../apps/api/src/modules/geolocation/http/accept-language.js";

test("Accept-Language yields valid tags ordered by quality, ignoring wildcards and junk", () => {
  assert.deepEqual(acceptedLanguages("fr-CH, fr;q=0.9, en;q=0.8, *;q=0.5"), ["fr-CH", "fr", "en"]);
  assert.deepEqual(acceptedLanguages("EN-us;q=0.4,ar;q=0.9,de;q=0"), ["ar", "en-us"]);
  assert.deepEqual(acceptedLanguages("not a tag, x"), []);
  assert.deepEqual(acceptedLanguages(undefined), []);
  // A hostile header is truncated, not parsed in full.
  assert.deepEqual(acceptedLanguages(`${"a".repeat(300)},fr`), []);
  assert.equal(
    acceptedLanguages(Array.from({ length: 40 }, (_, i) => `x${"y".repeat(i % 2)}`).join(","))
      .length <= 12,
    true,
  );
});
