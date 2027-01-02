import assert from "node:assert/strict";
import test from "node:test";
import { VENUE_ACTIVITY_CATALOG } from "@hooma/contracts/venues";
import { resolveVenueDirectoryFilters } from "../packages/frontend/src/venues/venue-directory-filters.ts";

test("venue directory ignores categories and activities outside the chosen kind", () => {
  const gym = resolveVenueDirectoryFilters(new URLSearchParams({ kind: "GYM" }));
  const foreign = VENUE_ACTIVITY_CATALOG.find(
    (item) =>
      item.kind === "RENTAL" && !gym.activities.some((entry) => entry.category === item.category),
  )!;
  assert.ok(foreign);
  const result = resolveVenueDirectoryFilters(
    new URLSearchParams({
      kind: "GYM",
      category: foreign.category,
      activityId: foreign.id,
    }),
  );
  assert.equal(result.kind, "GYM");
  assert.equal(result.group, undefined);
  assert.equal(result.activity, undefined);
});

test("activity filter is visible only under its matching category; query is normalized", () => {
  const first = VENUE_ACTIVITY_CATALOG.find((item) => item.kind === "RENTAL")!;
  const other = VENUE_ACTIVITY_CATALOG.find(
    (item) => item.kind === "RENTAL" && item.category !== first.category,
  )!;
  const valid = resolveVenueDirectoryFilters(
    new URLSearchParams({
      kind: "RENTAL",
      category: first.category,
      activityId: first.id,
      q: "  padel  ",
    }),
  );
  assert.equal(valid.group, first.category);
  assert.equal(valid.activity?.id, first.id);
  assert.equal(valid.query, "padel");
  const mismatch = resolveVenueDirectoryFilters(
    new URLSearchParams({
      kind: "RENTAL",
      category: first.category,
      activityId: other.id,
    }),
  );
  assert.equal(mismatch.group, first.category);
  assert.equal(mismatch.activity, undefined);
  assert.equal(
    resolveVenueDirectoryFilters(new URLSearchParams({ kind: "RENTAL", activityId: first.id }))
      .activity,
    undefined,
  );
});
