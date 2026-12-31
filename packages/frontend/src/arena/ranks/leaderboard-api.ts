import type { ArenaLeaderboardPerson } from "@hooma/contracts/arena";
import type {
  ArenaTeamStanding,
  FixtureFilters,
  PublicTeamFixturePage,
} from "@hooma/contracts/team-games";
import { request, type HoomaTransport } from "../../http";
import { publicTeamFixtures } from "../../teams/public-team-fixtures";

export async function readLeaderboardMatches(
  transport: HoomaTransport,
  token: string | undefined,
  filters: FixtureFilters,
  signal: AbortSignal,
): Promise<PublicTeamFixturePage> {
  const cursor: { teams: string | null; tournaments: string | null } | null = token
    ? JSON.parse(token)
    : null;
  const empty = { items: [], nextCursor: null };
  const matchFilters: FixtureFilters = {
    ...(filters.season !== undefined ? { season: filters.season } : {}),
    ...(filters.venueCountry ? { venueCountry: filters.venueCountry } : {}),
    ...(filters.format ? { format: filters.format } : {}),
  };
  const [teams, tournaments] = await Promise.all([
    !cursor || cursor.teams
      ? publicTeamFixtures(
          transport,
          "challenge",
          cursor?.teams ?? null,
          false,
          signal,
          matchFilters,
        )
      : empty,
    !cursor || cursor.tournaments
      ? publicTeamFixtures(
          transport,
          "tournament",
          cursor?.tournaments ?? null,
          false,
          signal,
          matchFilters,
        )
      : empty,
  ]);
  return {
    items: [...teams.items, ...tournaments.items],
    nextCursor:
      teams.nextCursor || tournaments.nextCursor
        ? JSON.stringify({ teams: teams.nextCursor, tournaments: tournaments.nextCursor })
        : null,
  };
}

export function readLeaderboardTable(
  transport: HoomaTransport,
  filters: FixtureFilters,
  signal: AbortSignal,
) {
  const query = new URLSearchParams();
  if (filters.season !== undefined) query.set("season", String(filters.season));
  if (filters.country) query.set("country", filters.country);
  if (filters.format) query.set("format", filters.format);
  return request<{ items: ArenaTeamStanding[] }>(
    transport,
    `/api/public/v1/arena/leaderboard/table?${query}`,
    { signal },
  );
}

export function readLeaderboardPeople(
  transport: HoomaTransport,
  view: "players" | "athletes",
  cursor: string | undefined,
  signal: AbortSignal,
) {
  return request<{ items: ArenaLeaderboardPerson[]; nextCursor: string | null }>(
    transport,
    `/api/public/v1/arena/leaderboard/${view}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    { signal },
  );
}
