import assert from "node:assert/strict";
import test from "node:test";
import { pitchDirectorySource } from "@hooma/domain/pitch";

test("verified ownership controls current Pitch discovery without rewriting provenance", () => {
  assert.equal(pitchDirectorySource("FANHUB", false), "FANHUB");
  assert.equal(pitchDirectorySource("OWNER", false), "OWNER");
  assert.equal(pitchDirectorySource("FANHUB", true), "OWNER");
  assert.equal(pitchDirectorySource("OWNER", true), "OWNER");
  assert.equal(pitchDirectorySource(null, false), null);
  assert.equal(pitchDirectorySource(null, true), "OWNER");
});
