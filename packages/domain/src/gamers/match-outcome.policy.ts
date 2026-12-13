import type { GamerMatchSide } from "@hooma/contracts/gamers";

/** One participant's scorecard as stored: both scores are in challenger/challenged terms. */
export type GamerMatchScorecard = {
  readonly side: GamerMatchSide;
  readonly challengerScore: number;
  readonly challengedScore: number;
};

export type GamerMatchOutcomeDecision =
  | { readonly kind: "WAIT" }
  | { readonly kind: "DISPUTE" }
  | {
      readonly kind: "VERIFY";
      readonly challengerScore: number;
      readonly challengedScore: number;
      readonly winnerSide: GamerMatchSide | null;
      readonly resolution: "MATCHED_SUBMISSIONS" | "SINGLE_SUBMISSION_TIMEOUT";
    };

export function gamerMatchWinnerSide(
  challengerScore: number,
  challengedScore: number,
): GamerMatchSide | null {
  if (challengerScore === challengedScore) return null;
  return challengerScore > challengedScore ? "CHALLENGER" : "CHALLENGED";
}

/**
 * The EA FC result policy for a pending match. Pure and time-injected: callers must evaluate it on
 * submissions read while they hold the match row lock, so the decision cannot use a stale snapshot.
 *
 * - Two submissions: verify when both scorecards agree, otherwise dispute. A missing side waits.
 * - One submission: verify it only after the submission deadline has passed, otherwise wait.
 */
export function decideGamerMatchOutcome(input: {
  readonly submissions: readonly GamerMatchScorecard[];
  readonly submissionDeadline: Date | null;
  readonly now: Date;
}): GamerMatchOutcomeDecision {
  if (input.submissions.length >= 2) {
    const challenger = input.submissions.find((item) => item.side === "CHALLENGER");
    const challenged = input.submissions.find((item) => item.side === "CHALLENGED");
    if (!challenger || !challenged) return { kind: "WAIT" };
    const aligned =
      challenger.challengerScore === challenged.challengerScore &&
      challenger.challengedScore === challenged.challengedScore;
    if (!aligned) return { kind: "DISPUTE" };
    return verified(challenger, "MATCHED_SUBMISSIONS");
  }

  const submission = input.submissions[0];
  if (!submission || !input.submissionDeadline || input.submissionDeadline > input.now) {
    return { kind: "WAIT" };
  }
  return verified(submission, "SINGLE_SUBMISSION_TIMEOUT");
}

function verified(
  scorecard: GamerMatchScorecard,
  resolution: "MATCHED_SUBMISSIONS" | "SINGLE_SUBMISSION_TIMEOUT",
): GamerMatchOutcomeDecision {
  return {
    kind: "VERIFY",
    challengerScore: scorecard.challengerScore,
    challengedScore: scorecard.challengedScore,
    winnerSide: gamerMatchWinnerSide(scorecard.challengerScore, scorecard.challengedScore),
    resolution,
  };
}
