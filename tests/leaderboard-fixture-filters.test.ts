import assert from "node:assert/strict";
import test from "node:test";
import { ISO_3166_ALPHA_2_CODES, teamCreateSchema, teamUpdateSchema } from "@hooma/contracts";
import { COUNTRY_CODES } from "@hooma/contracts/countries";
import { fixtureSeasonBounds, publicTeamFixturesQuerySchema } from "@hooma/contracts/team-games";
import type { PrismaClient } from "@hooma/database";
import { PrismaTeamRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team.repository.js";
import { PrismaTournamentRepository } from "../apps/api/src/modules/tournaments/infrastructure/prisma-tournament.repository.js";
import { TournamentService } from "../apps/api/src/modules/tournaments/application/tournament.service.js";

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

test("venue country is a distinct ISO filter and leaves team country available", () => {
  const filters = publicTeamFixturesQuerySchema.parse({
    country: "MA",
    venueCountry: "TN",
    season: "2027",
    format: "SEVEN_V_SEVEN",
  });
  assert.equal(filters.country, "MA");
  assert.equal(filters.venueCountry, "TN");
  assert.equal(publicTeamFixturesQuerySchema.parse({ venueCountry: "XK" }).venueCountry, "XK");
  assert.equal(
    publicTeamFixturesQuerySchema.safeParse({ venueCountry: "Worldwide" }).success,
    false,
  );
});

test("Team fixtures filter current game venue before cursor pagination, with challenge fallback", async () => {
  let query: any;
  const database = {
    teamChallenge: {
      findMany: async (input: unknown) => {
        query = input;
        return [];
      },
    },
  } as unknown as PrismaClient;
  await new PrismaTeamRepository(database).publicFixtures("cursor-1", false, {
    venueCountry: "TN",
    season: 2027,
    format: "SEVEN_V_SEVEN",
  });

  assert.equal(query.take, 31);
  assert.equal(query.where.id.lt, "cursor-1");
  const venueClause = query.where.AND.find((clause: any) =>
    clause.OR?.some((branch: any) => branch.game?.is?.OR !== undefined),
  );
  assert.ok(venueClause);
  const currentGame = venueClause.OR.find((branch: any) => branch.game)?.game.is;
  const proposedChallenge = venueClause.OR.find((branch: any) => branch.game === null);
  assert.equal(currentGame.OR[0].place.is.countryCode, "TN");
  assert.equal(currentGame.OR[1].venueCountryCode, "TN");
  assert.equal(proposedChallenge.OR[0].place.is.countryCode, "TN");
  assert.equal(proposedChallenge.OR[1].venueCountryCode, "TN");
  assert.ok(
    query.where.AND.some(
      (clause: any) => clause.OR?.[0]?.game === null && clause.OR?.[0]?.proposedAt,
    ),
  );
});

test("Tournament fixture country filters canonical Pitches and confirmed manual addresses in SQL before pagination", async () => {
  let query: any;
  const database = {
    tournamentMatch: {
      findMany: async (input: unknown) => {
        query = input;
        return [];
      },
    },
  } as unknown as PrismaClient;
  const repository = new PrismaTournamentRepository(database, {} as any);
  await repository.publicFixtures("match-cursor", false, {
    venueCountry: "TN",
    venuePlaceIds: ["pitch-tunisia-1"],
    season: 2027,
    format: "SEVEN_V_SEVEN",
  });

  assert.equal(query.take, 31);
  assert.equal(query.where.id.lt, "match-cursor");
  assert.equal(query.where.home.status, "ACCEPTED");
  const venueOr = query.where.AND.find((clause: any) => Array.isArray(clause.OR))?.OR;
  assert.ok(venueOr);
  assert.ok(
    venueOr.some(
      (clause: any) =>
        clause.venue?.path?.join(".") === "placeId" && clause.venue.equals === "pitch-tunisia-1",
    ),
  );
  assert.ok(
    venueOr.some((clause: any) =>
      clause.AND?.some(
        (part: any) => part.venue?.path?.join(".") === "kind" && part.venue.equals === "ADDRESS",
      ),
    ),
  );
  assert.ok(
    venueOr.some((clause: any) =>
      clause.AND?.some(
        (part: any) =>
          part.venue?.path?.join(".") === "venueCountryCode" && part.venue.equals === "TN",
      ),
    ),
  );
  assert.ok(
    !venueOr.some((clause: any) =>
      clause.AND?.some(
        (part: any) => part.venue?.path?.join(".") === "kind" && part.venue.equals === "COMMUNITY",
      ),
    ),
  );
  assert.equal(query.where.tournament.format, "SEVEN_V_SEVEN");
  assert.equal(query.where.scheduledAt.gte.toISOString(), "2027-01-01T00:00:00.000Z");
});

test("Tournament service resolves venue country through approved canonical Pitch geography", async () => {
  let repositoryFilters: any;
  const teams = {
    publicTeamIdsInCountry: async () => [],
    publicIdentities: async () => [],
  };
  const repository = {
    publicFixtures: async (
      _cursor: string | undefined,
      _live: boolean | undefined,
      filters: any,
    ) => {
      repositoryFilters = filters;
      return { items: [], nextCursor: null };
    },
  };
  const venues = {
    pitchPlaceIdsInCountry: async (country: string) => {
      assert.equal(country, "TN");
      return ["approved-tunisian-pitch"];
    },
    pitchGeographies: async () => new Map(),
  };
  const service = new TournamentService(
    repository as any,
    teams as any,
    undefined,
    undefined,
    venues,
  );
  await service.publicFixtures(undefined, false, {
    venueCountry: "TN",
    season: 2027,
    format: "SEVEN_V_SEVEN",
  });
  assert.deepEqual(repositoryFilters, {
    season: 2027,
    format: "SEVEN_V_SEVEN",
    venueCountry: "TN",
    venuePlaceIds: ["approved-tunisian-pitch"],
  });
});
