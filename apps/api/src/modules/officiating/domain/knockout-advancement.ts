import type { EventRow } from "../application/referee-board.store.js";
import { effectiveMatchEvents } from "./official-facts.js";
import { goalsFor } from "./match-clock.js";

export interface AdvancementEvidence {
  readonly homeGoals: number;
  readonly awayGoals: number;
  readonly homeRedCards: number;
  readonly awayRedCards: number;
  readonly homeYellowCards: number;
  readonly awayYellowCards: number;
  readonly homeFouls: number;
  readonly awayFouls: number;
}

export interface KnockoutAdvancement {
  readonly winnerSide: "HOME" | "AWAY";
  readonly method: "ADVANCEMENT_BETTER_STATS" | "ADVANCEMENT_COIN_TOSS";
  readonly evidence: AdvancementEvidence;
}

/** Selects only from this match's effective recorded events. coin is server supplied and persisted with the result. */
export function resolveKnockoutAdvancement(
  events: readonly EventRow[],
  coin: 0 | 1,
): KnockoutAdvancement {
  const effective = effectiveMatchEvents(events);
  const goals = goalsFor(effective);
  const evidence: AdvancementEvidence = {
    homeGoals: goals.home,
    awayGoals: goals.away,
    homeRedCards: redCards(effective, "HOME"),
    awayRedCards: redCards(effective, "AWAY"),
    homeYellowCards: count(effective, "CARD", "HOME", "YELLOW"),
    awayYellowCards: count(effective, "CARD", "AWAY", "YELLOW"),
    homeFouls: count(effective, "FOUL", "HOME"),
    awayFouls: count(effective, "FOUL", "AWAY"),
  };
  const comparisons: readonly [number, number][] = [
    [evidence.homeGoals, evidence.awayGoals],
    [evidence.awayRedCards, evidence.homeRedCards],
    [evidence.awayYellowCards, evidence.homeYellowCards],
    [evidence.awayFouls, evidence.homeFouls],
  ];
  for (const [homeAdvantage, awayAdvantage] of comparisons) {
    if (homeAdvantage !== awayAdvantage) {
      return {
        winnerSide: homeAdvantage > awayAdvantage ? "HOME" : "AWAY",
        method: "ADVANCEMENT_BETTER_STATS",
        evidence,
      };
    }
  }
  return { winnerSide: coin === 0 ? "HOME" : "AWAY", method: "ADVANCEMENT_COIN_TOSS", evidence };
}

function count(
  events: readonly EventRow[],
  kind: "CARD" | "FOUL",
  side: "HOME" | "AWAY",
  cardKind?: "YELLOW",
): number {
  return events.filter(
    (event) =>
      event.kind === kind &&
      event.side === side &&
      (cardKind === undefined || event.cardKind === cardKind),
  ).length;
}

function redCards(events: readonly EventRow[], side: "HOME" | "AWAY"): number {
  const yellows = new Map<string, number>();
  for (const event of events) {
    if (
      event.kind === "CARD" &&
      event.side === side &&
      event.cardKind === "YELLOW" &&
      event.playerUserId
    ) {
      yellows.set(event.playerUserId, (yellows.get(event.playerUserId) ?? 0) + 1);
    }
  }
  const directReds = events.filter(
    (event) => event.kind === "CARD" && event.side === side && event.cardKind === "RED",
  ).length;
  const secondCautions = [...yellows.values()].filter((number) => number >= 2).length;
  return directReds + secondCautions;
}
