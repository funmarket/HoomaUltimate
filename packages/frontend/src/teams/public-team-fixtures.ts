import type {
  FixtureFilters,
  PublicTeamFixture,
  PublicTeamFixturePage,
} from "@hooma/contracts/team-games";
import { request, type HoomaTransport } from "../http";

export function publicTeamFixtures(
  transport: HoomaTransport,
  kind: "challenge" | "tournament",
  cursor: string | null,
  live: boolean,
  signal: AbortSignal,
  filters: FixtureFilters = {},
) {
  const path = kind === "challenge" ? "teams/challenge-feed" : "tournaments/fixture-feed";
  const query = new URLSearchParams();
  if (cursor) query.set("cursor", cursor);
  if (live) query.set("live", "true");
  if (filters.season !== undefined) query.set("season", String(filters.season));
  if (filters.country) query.set("country", filters.country);
  if (filters.format) query.set("format", filters.format);
  return request<PublicTeamFixturePage>(transport, `/api/public/v1/${path}?${query}`, { signal });
}

export function publicTeamFixture(
  transport: HoomaTransport,
  kind: "challenge" | "game",
  id: string,
  signal?: AbortSignal,
) {
  const key = encodeURIComponent(id);
  const path = kind === "challenge" ? `challenges/${key}` : `games/${key}/challenge-summary`;
  return request<PublicTeamFixture>(
    transport,
    `/api/public/v1/teams/${path}`,
    signal ? { signal } : undefined,
  );
}

export function publicFixtureHref(fixture: PublicTeamFixture) {
  const id = encodeURIComponent(fixture.id);
  if (fixture.tournament)
    return `/tournaments/${encodeURIComponent(fixture.tournament.id)}/matches/${id}`;
  return fixture.gameId
    ? `/teams/games/${encodeURIComponent(fixture.gameId)}`
    : `/teams/challenges/${id}`;
}
