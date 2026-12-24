import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveApiPathUrl,
  resolveCanonicalUserPhotoUrl,
} from "../packages/frontend/src/user-photo.js";

test("managed canonical user photos resolve against the API origin", () => {
  const path = "/api/public/v1/profiles/avatar/user-1/3a999be2-e8be-4a9d-bc61-4f526fbd4a13";
  assert.equal(
    resolveCanonicalUserPhotoUrl(path, "http://localhost:3000/"),
    `http://localhost:3000${path}`,
  );
  assert.equal(resolveCanonicalUserPhotoUrl(path, ""), path);
  assert.equal(
    resolveCanonicalUserPhotoUrl("https://example.com/avatar.png", "http://localhost:3000"),
    "https://example.com/avatar.png",
  );
  assert.equal(resolveCanonicalUserPhotoUrl(null, "http://localhost:3000"), null);
  assert.equal(
    resolveApiPathUrl("/api/v1/rides/driver-profile/photo", "https://api.hooma.example"),
    "https://api.hooma.example/api/v1/rides/driver-profile/photo",
  );
});
