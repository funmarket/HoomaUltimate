import assert from "node:assert/strict";
import test from "node:test";
import {
  parsePitchSearchFilters,
  serializePitchSearchFilters,
} from "../packages/frontend/src/pitch/pitch-search-state.js";

test("Pitch search URL state round-trips the selected filters for browser history", () => {
  const filters = {
    q: "Tunis",
    submissionOrigin: "FANHUB" as const,
    placeId: "place-1",
    format: "FIVE_V_FIVE" as const,
    date: "2030-06-12",
    fromTime: "18:00",
    toTime: "20:00",
    surfaceType: "ARTIFICIAL_TURF" as const,
    environment: "OUTDOOR" as const,
  };
  const query = serializePitchSearchFilters(filters);

  assert.deepEqual(parsePitchSearchFilters(`?${query}`, "2030-06-11"), filters);
  assert.deepEqual(parsePitchSearchFilters("?format=INVALID&date=nope", "2030-06-11"), {
    date: "2030-06-11",
  });
});
