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

export function tableFromFixtures(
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
  return leagueStandings([...teams.keys()], matches, include)
    .slice(0, 20)
    .map(({ entryId, ...row }) => ({
      ...row,
      team: teams.get(entryId)!,
      lastFive: last.get(entryId) ?? [],
    }));
}

/** Arena combines the published results. Teams and Tournaments remain the result authorities. */
export function createArenaTeamTable(
  teamFixtures: Feed,
  tournamentFixtures: Feed,
  countryTeams: (country: NonNullable<FixtureFilters["country"]>) => Promise<readonly string[]>,
) {
  return async function teamTable(filters: FixtureFilters) {
    const [teams, tournaments, country] = await Promise.all([
      readOfficial(teamFixtures, filters),
      readOfficial(tournamentFixtures, filters),
      filters.country ? countryTeams(filters.country) : undefined,
    ]);
    return { items: tableFromFixtures([...teams, ...tournaments], country && new Set(country)) };
  };
}
