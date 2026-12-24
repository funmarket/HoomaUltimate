import { knockoutAdvancement } from "@hooma/contracts/tournaments";

/** One slot of a single-elimination bracket. Round 1 is the first round; positions start at 1. */
export interface BracketMatch {
  readonly round: number;
  readonly position: number;
  readonly homeEntryId: string | null;
  readonly awayEntryId: string | null;
  /** Set only for a first-round bye, whose lone entry advances without a match being played. */
  readonly winnerEntryId: string | null;
}

export interface BracketSlot {
  readonly round: number;
  readonly position: number;
  readonly side: "home" | "away";
}

/** Seeds 1..size in bracket order, so the top seeds can only meet in the latest rounds. */
function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, next - seed]);
  }
  return order;
}

export function bracketRounds(teamCount: number): number {
  return Math.ceil(Math.log2(teamCount));
}

/** Where the winner of a match goes, or null for the final (the topology is owned by the shared contract). */
export function advancementSlot(
  round: number,
  position: number,
  totalRounds: number,
): BracketSlot | null {
  return knockoutAdvancement(round, position, totalRounds);
}

/**
 * Derives the complete bracket from the entries in seed order (index 0 = top seed). A field that is not a power of
 * two gives the top seeds first-round byes; a bye entry is already advanced into its second-round slot.
 */
export function buildKnockoutBracket(entryIdsInSeedOrder: readonly string[]): BracketMatch[] {
  const teamCount = entryIdsInSeedOrder.length;
  if (teamCount < 2) throw new RangeError("A knockout bracket needs at least two entries");
  const rounds = bracketRounds(teamCount);
  const size = 2 ** rounds;
  const order = seedOrder(size);
  const entryForSeed = (seed: number): string | null => entryIdsInSeedOrder[seed - 1] ?? null;

  const slots = new Map<
    string,
    { home: string | null; away: string | null; winner: string | null }
  >();
  const key = (round: number, position: number): string => `${round}:${position}`;
  for (let round = 1; round <= rounds; round += 1) {
    for (let position = 1; position <= size / 2 ** round; position += 1) {
      slots.set(key(round, position), { home: null, away: null, winner: null });
    }
  }
  for (let position = 1; position <= size / 2; position += 1) {
    const match = slots.get(key(1, position));
    if (!match) continue;
    match.home = entryForSeed(order[(position - 1) * 2] as number);
    match.away = entryForSeed(order[(position - 1) * 2 + 1] as number);
    const bye = match.home && !match.away ? match.home : null;
    if (bye) {
      match.winner = bye;
      const next = advancementSlot(1, position, rounds);
      const target = next ? slots.get(key(next.round, next.position)) : null;
      if (next && target) target[next.side] = bye;
    }
  }
  return [...slots.entries()].map(([slotKey, value]) => {
    const [round, position] = slotKey.split(":").map(Number) as [number, number];
    return {
      round,
      position,
      homeEntryId: value.home,
      awayEntryId: value.away,
      winnerEntryId: value.winner,
    };
  });
}

export interface MatchResultInput {
  readonly homeScore: number;
  readonly awayScore: number;
  readonly homePenalties?: number | undefined;
  readonly awayPenalties?: number | undefined;
}

/** The winning side of a knockout match, or null when the result cannot decide one. */
export function decideWinner(result: MatchResultInput): "home" | "away" | null {
  const { homeScore, awayScore, homePenalties, awayPenalties } = result;
  if (homeScore !== awayScore)
    return homePenalties === undefined ? (homeScore > awayScore ? "home" : "away") : null;
  if (homePenalties === undefined || awayPenalties === undefined) return null;
  if (homePenalties === awayPenalties) return null;
  return homePenalties > awayPenalties ? "home" : "away";
}
