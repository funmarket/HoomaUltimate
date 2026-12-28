import type { ArenaChallenge, ArenaChallengeParticipant } from "@hooma/contracts/arena";
import { ARENA_LIVE_EARLY_MS } from "@hooma/contracts/arena-live";
import { outcomeText } from "./arena-challenge-text";

/** Where a challenge stands for the athlete looking at it, and so what they can do next. */
export type ChallengeStage =
  | "incoming"
  | "sent"
  | "accepted"
  | "report"
  | "waiting"
  | "confirm"
  | "dispute"
  | "settling"
  | "settle"
  | "golive"
  | "onair"
  | "closing"
  | "over"
  | "closed";

export function challengeStage(challenge: ArenaChallenge, now = Date.now()): ChallengeStage {
  const { viewerRole, startsAt } = challenge;
  switch (challenge.status) {
    case "PENDING":
      return viewerRole === "CHALLENGED" ? "incoming" : "sent";
    case "ACCEPTED": {
      if (challenge.decidedBy === "ATHLETES")
        return Date.parse(startsAt) > now ? "accepted" : "report";
      if (challenge.viewerStream) return challenge.viewerStream === "LIVE" ? "onair" : "closing";
      return Date.parse(startsAt) - now > ARENA_LIVE_EARLY_MS ? "accepted" : "golive";
    }
    case "RESULT_PENDING":
      return challenge.resultProposals.at(-1)?.submittedByRole === viewerRole
        ? "waiting"
        : "confirm";
    case "DISPUTED":
      if (!challenge.settle) return "dispute";
      return challenge.settle.proposedByRole === viewerRole ? "settling" : "settle";
    case "COMPLETED":
      return "over";
    default:
      return "closed";
  }
}

type Row = { readonly says: string; readonly action: string; readonly mine: boolean };
const row = (says: string, action: string, mine = false): Row => ({ says, action, mine });

/** One line and one button for each; `mine` when the challenge waits for the viewer. */
const ROWS: Record<Exclude<ChallengeStage, "over" | "closed">, Row> = {
  incoming: row("Called you out", "Answer", true),
  sent: row("Waiting for an answer", "Open"),
  accepted: row("Accepted", "Open"),
  report: row("How did it end?", "Add score", true),
  waiting: row("Waiting for their answer", "Open"),
  confirm: row("Is this score right?", "Check", true),
  dispute: row("You don't agree", "Settle it", true),
  settling: row("Live proposed", "Open"),
  settle: row("Wants to settle it live", "Answer", true),
  golive: row("You go live", "Go live", true),
  onair: row("You are live now", "Open"),
  closing: row("Voting closes soon", "Open"),
};
const CLOSED: Partial<Record<ArenaChallenge["status"], string>> = {
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  EXPIRED: "Not answered in time",
};

export function challengeRow(challenge: ArenaChallenge): Row {
  const stage = challengeStage(challenge);
  if (stage === "closed") return row(CLOSED[challenge.status] ?? "Over", "See");
  if (stage === "over")
    return row(
      challenge.winner === challenge.viewerRole ? "You won" : outcomeText(challenge),
      "See",
    );
  const { status, settle, viewerRole } = challenge;
  if (status === "ACCEPTED" && settle && settle.proposedByRole !== viewerRole)
    return row("New time proposed", "Answer", true);
  return ROWS[stage];
}

/** The two athletes as the viewer sees them. */
export function sidesOf({ viewerRole, challenger, challenged }: ArenaChallenge): {
  readonly viewer: ArenaChallengeParticipant;
  readonly opponent: ArenaChallengeParticipant;
} {
  return viewerRole === "CHALLENGER"
    ? { viewer: challenger, opponent: challenged }
    : { viewer: challenged, opponent: challenger };
}

/** The score that counts, or that one athlete is asked to confirm. */
export const currentScore = ({ resultProposals }: ArenaChallenge) =>
  resultProposals.find(({ status }) => status === "CONFIRMED") ?? resultProposals.at(-1) ?? null;
