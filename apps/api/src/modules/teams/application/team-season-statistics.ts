import type {
  FixtureFilters,
  PublicTeamFixture,
  PublicTeamFixturePage,
} from "@hooma/contracts/team-games";
import { leagueStandings } from "../../tournaments/domain/league.js";

type Feed = (
  cursor: string | undefined,
  live: boolean,
  filters: FixtureFilters,
) => Promise<PublicTeamFixturePage>;
type Side = NonNullable<PublicTeamFixture["home"]>;
type Form = "W" | "D" | "L";

async function readOfficial(feed: Feed, filters: FixtureFilters) {
  const matches: PublicTeamFixture[] = [];
  let cursor: string | undefined;
  do {
    const page = await feed(cursor, false, { ...filters, official: "true" });
    matches.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return matches;
}

export function seasonStandingsFromFixtures(
  fixtures: readonly PublicTeamFixture[],
  include?: ReadonlySet<string>,
) {
  const teams = new Map<string, Side>();
  const last = new Map<string, Form[]>();
  const seen = new Set<string>();
  const byKickoff = [...fixtures].sort(
    (a, b) =>
      (b.startsAt ?? "").localeCompare(a.startsAt ?? "") ||
      `${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`),
  );
  function append(id: string, form: Form) {
    const existing = last.get(id) ?? [];
    if (existing.length < 5) last.set(id, [...existing, form]);
  }
  const matches = byKickoff.flatMap((fixture) => {
    const { home, away, score, startsAt } = fixture;
    const key =
      fixture.kind === "challenge"
        ? `game:${fixture.gameId ?? fixture.id}`
        : `tournament:${fixture.id}`;
    if (fixture.status !== "COMPLETED" || !home || !away || !score || !startsAt || seen.has(key))
      return [];
    seen.add(key);
    teams.set(home.id, home);
    teams.set(away.id, away);
    append(home.id, score.home === score.away ? "D" : score.home > score.away ? "W" : "L");
    append(away.id, score.home === score.away ? "D" : score.away > score.home ? "W" : "L");
    return [
      {
        homeEntryId: home.id,
        awayEntryId: away.id,
        homeScore: score.home,
        awayScore: score.away,
        completedAt: startsAt,
      },
    ];
  });
  return leagueStandings([...teams.keys()], matches, include).map(({ entryId, ...row }) => ({
    ...row,
    team: teams.get(entryId)!,
    lastFive: last.get(entryId) ?? [],
  }));
}

/** One standings projection for Team pages and Arena; source domains retain result ownership. */
export function createTeamSeasonStatistics(
  teamFixtures: Feed,
  tournamentFixtures: Feed,
  countryTeams: (country: NonNullable<FixtureFilters["country"]>) => Promise<readonly string[]>,
) {
  async function read(filters: FixtureFilters, included?: ReadonlySet<string>) {
    const [teams, tournaments] = await Promise.all([
      readOfficial(teamFixtures, filters),
      readOfficial(tournamentFixtures, filters),
    ]);
    return seasonStandingsFromFixtures([...teams, ...tournaments], included);
  }
  return {
    async table(filters: FixtureFilters) {
      const included = filters.country ? new Set(await countryTeams(filters.country)) : undefined;
      if (included?.size === 0) return { items: [] };
      return { items: (await read(filters, included)).slice(0, 20) };
    },
    async forTeam(teamId: string, filters: Pick<FixtureFilters, "season" | "format">) {
      const [row] = await read({ ...filters, teamId }, new Set([teamId]));
      if (!row) return null;
      const { rank, ...stats } = row;
      void rank;
      return stats;
    },
  };
}
