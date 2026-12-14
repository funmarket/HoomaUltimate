/**
 * Points League rules (V6 T04, owner-approved defaults): a single round robin, 3/1/0 points, goal difference and
 * then goals scored as the tie-breakers, shared rank for a tie the rules do not separate, and an initial cap of
 * 16 Teams (the cap is enforced by the contract). A confirmed draw has no winner. Standings derive only from official (completed) results.
 */

export interface LeagueFixture {
  readonly matchday: number;
  readonly position: number;
  readonly homeEntryId: string;
  readonly awayEntryId: string;
}

/**
 * Deterministic single round robin (circle method): every unordered pair meets exactly once, no Team plays twice
 * on one matchday, and an odd field rests one Team per matchday without a phantom fixture.
 * Four Teams give six fixtures over three matchdays; five give ten over five.
 */
export function roundRobin(order: readonly string[]): LeagueFixture[] {
  if (new Set(order).size !== order.length) {
    throw new RangeError("A round robin needs distinct Teams");
  }
  const slots: (string | null)[] = [...order];
  if (slots.length % 2 === 1) slots.push(null);
  const size = slots.length;
  const fixtures: LeagueFixture[] = [];
  for (let day = 0; day < size - 1; day++) {
    let position = 0;
    for (let i = 0; i < size / 2; i++) {
      const a = slots[i] ?? null;
      const b = slots[size - 1 - i] ?? null;
      if (a === null || b === null) continue;
      // Home and away alternate across matchdays so no Team is always the home side.
      const flip = (day + i) % 2 === 0;
      position += 1;
      fixtures.push({
        matchday: day + 1,
        position,
        homeEntryId: flip ? a : b,
        awayEntryId: flip ? b : a,
      });
    }
    // Keep the first slot fixed and rotate the rest one place.
    const last = slots.pop() as string | null;
    slots.splice(1, 0, last);
  }
  return fixtures;
}

export interface LeagueMatchFact {
  readonly homeEntryId: string | null;
  readonly awayEntryId: string | null;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly completedAt: Date | string | null;
}

export interface LeagueStanding {
  readonly entryId: string;
  readonly rank: number;
  readonly played: number;
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
  readonly goalsFor: number;
  readonly goalsAgainst: number;
  readonly goalDifference: number;
  readonly points: number;
}

/**
 * The table of official results. A match counts only once it is completed and both scores are recorded, so a
 * provisional or unrecorded fixture never moves a Team. Equal points, goal difference and goals scored share a rank.
 */
export function leagueStandings(
  entryIds: readonly string[],
  matches: readonly LeagueMatchFact[],
): LeagueStanding[] {
  const rows = new Map(
    entryIds.map((entryId) => [
      entryId,
      { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0 },
    ]),
  );
  for (const match of matches) {
    if (!match.completedAt) continue;
    if (match.homeEntryId === null || match.awayEntryId === null) continue;
    if (match.homeScore === null || match.awayScore === null) continue;
    const home = rows.get(match.homeEntryId);
    const away = rows.get(match.awayEntryId);
    if (!home || !away) continue;
    home.played += 1;
    away.played += 1;
    home.goalsFor += match.homeScore;
    home.goalsAgainst += match.awayScore;
    away.goalsFor += match.awayScore;
    away.goalsAgainst += match.homeScore;
    if (match.homeScore > match.awayScore) {
      home.won += 1;
      away.lost += 1;
    } else if (match.homeScore < match.awayScore) {
      away.won += 1;
      home.lost += 1;
    } else {
      home.drawn += 1;
      away.drawn += 1;
    }
  }
  const scored = [...rows.entries()].map(([entryId, row]) => ({
    entryId,
    ...row,
    goalDifference: row.goalsFor - row.goalsAgainst,
    points: row.won * 3 + row.drawn,
  }));
  scored.sort(
    (a, b) =>
      b.points - a.points ||
      b.goalDifference - a.goalDifference ||
      b.goalsFor - a.goalsFor ||
      a.entryId.localeCompare(b.entryId),
  );
  // Strictly better on the ordered criteria; equal on all three shares the rank.
  const better = (other: (typeof scored)[number], row: (typeof scored)[number]): boolean =>
    other.points > row.points ||
    (other.points === row.points &&
      (other.goalDifference > row.goalDifference ||
        (other.goalDifference === row.goalDifference && other.goalsFor > row.goalsFor)));
  return scored.map((row) => ({
    ...row,
    rank: 1 + scored.filter((other) => better(other, row)).length,
  }));
}

/**
 * The champion is declared only when every fixture has an official result and one Team stands alone at rank 1.
 * A shared first place declares no champion; no arbitrary tie-break is invented.
 */
export function leagueChampion(
  standings: readonly LeagueStanding[],
  allCompleted: boolean,
): string | null {
  if (!allCompleted || standings.length === 0) return null;
  const leaders = standings.filter((row) => row.rank === 1);
  return leaders.length === 1 ? leaders[0]!.entryId : null;
}
