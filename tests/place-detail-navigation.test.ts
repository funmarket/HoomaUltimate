import assert from "node:assert/strict";
import test from "node:test";
import {
  approvedPitchHref,
  legacyPitchRedirect,
} from "../packages/frontend/src/places/place-detail-navigation.ts";

const pitch = { id: "place-1", hasApprovedPitch: true };
const ordinaryPlace = { id: "place-1", hasApprovedPitch: false };

test("an approved Pitch uses its actual directory and keeps legacy claim context", () => {
  assert.equal(approvedPitchHref(pitch), "/pitch/place-1");
  assert.equal(legacyPitchRedirect(pitch, ""), "/pitch/place-1");
  assert.equal(legacyPitchRedirect(pitch, "?claim=1"), "/pitch/place-1?claim=1");
  assert.equal(approvedPitchHref({ id: "a/b", hasApprovedPitch: true }), "/pitch/a%2Fb");
});

test("explicit Watch event and directory context stay on the Watch presentation", () => {
  assert.equal(legacyPitchRedirect(pitch, "?eventId=event-1"), null);
  assert.equal(legacyPitchRedirect(pitch, "?surface=watch&claim=1"), null);
});

test("an ordinary or not-yet-approved Place never becomes a Pitch from its address or category", () => {
  assert.equal(approvedPitchHref(ordinaryPlace), null);
  assert.equal(legacyPitchRedirect(ordinaryPlace, "?claim=1"), null);
  assert.equal(legacyPitchRedirect({ id: "legacy-place" }, ""), null);
});
