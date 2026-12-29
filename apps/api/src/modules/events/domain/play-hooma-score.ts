interface PlayScoringFacts {
  goals: number;
  yellowCards: number;
  redCards: number;
}

/** Calculate from current outcomes. The seed participates once, even when no outcomes exist. */
export function summarizePlayHoomaScore(
  facts: readonly PlayScoringFacts[],
  participation: { organized: number; attended: number; noShows: number },
  coachCards: { scoringYellowCards: number; redCards: number } = {
    scoringYellowCards: 0,
    redCards: 0,
  },
  activeDays = 0,
) {
  let total =
    50 +
    activeDays * 100 +
    participation.organized * 100 +
    participation.attended * 85 +
    participation.noShows * 5 +
    coachCards.scoringYellowCards * 35 +
    coachCards.redCards * 15;
  let count =
    1 +
    activeDays +
    participation.organized +
    participation.attended +
    participation.noShows +
    coachCards.scoringYellowCards +
    coachCards.redCards;

  for (const { goals, yellowCards, redCards } of facts) {
    // The canonical facts already include the red from a second caution.
    const yellows = Math.min(yellowCards, 1);
    total += goals * 100 + yellows * 35 + redCards * 15;
    count += goals + yellows + redCards;
  }

  return { rating: Math.round(total / count), hasOutcomes: count > 1 };
}

export function calculatePlayHoomaScore(...args: Parameters<typeof summarizePlayHoomaScore>) {
  return summarizePlayHoomaScore(...args).rating;
}
