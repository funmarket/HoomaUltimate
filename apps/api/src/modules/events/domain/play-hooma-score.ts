interface PlayScoringFacts {
  goals: number;
  yellowCards: number;
  redCards: number;
}

/** Calculate from current outcomes. The seed participates once, even when no outcomes exist. */
export function calculatePlayHoomaScore(
  facts: readonly PlayScoringFacts[],
  participation: { organized: number; attended: number; noShows: number },
): number {
  let total =
    50 + participation.organized * 100 + participation.attended * 85 + participation.noShows * 5;
  let count = 1 + participation.organized + participation.attended + participation.noShows;

  for (const { goals, yellowCards, redCards } of facts) {
    // The canonical facts already include the red from a second caution.
    const yellows = Math.min(yellowCards, 1);
    total += goals * 100 + yellows * 35 + redCards * 15;
    count += goals + yellows + redCards;
  }

  return Math.round(total / count);
}
