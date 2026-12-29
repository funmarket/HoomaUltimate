import assert from "node:assert/strict";
import test from "node:test";
import { ISO_3166_ALPHA_2_CODES, teamCreateSchema, teamUpdateSchema } from "@hooma/contracts";
import { COUNTRY_CODES } from "@hooma/contracts/countries";
import { fixtureSeasonBounds, publicTeamFixturesQuerySchema } from "@hooma/contracts/team-games";

test("the country picker includes the complete ISO list", () => {
  assert.deepEqual(new Set(COUNTRY_CODES), new Set([...ISO_3166_ALPHA_2_CODES, "XK"]));
});

test("Team country is an optional ISO code and can be cleared", () => {
  assert.equal(teamCreateSchema.parse({ name: "Atlas" }).country, undefined);
  assert.equal(teamCreateSchema.parse({ name: "Atlas", country: "MA" }).country, "MA");
  assert.equal(teamUpdateSchema.parse({ country: null }).country, null);
  assert.equal(teamUpdateSchema.safeParse({ country: "Morocco" }).success, false);
});

test("public fixture filters validate country and format and use calendar-year bounds", () => {
  const filters = publicTeamFixturesQuerySchema.parse({
    season: "2026",
    country: "MA",
    format: "FIVE_V_FIVE",
    cursor: "next",
  });
  assert.equal(filters.season, 2026);
  assert.deepEqual(fixtureSeasonBounds(filters.season!), {
    gte: new Date("2026-01-01T00:00:00.000Z"),
    lt: new Date("2027-01-01T00:00:00.000Z"),
  });
  assert.equal(publicTeamFixturesQuerySchema.safeParse({ season: "2026.5" }).success, false);
  assert.equal(publicTeamFixturesQuerySchema.safeParse({ country: "Worldwide" }).success, false);
  assert.equal(publicTeamFixturesQuerySchema.safeParse({ format: "5v5" }).success, false);
});
