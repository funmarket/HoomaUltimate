import type {
  OfficiatingPreparation,
  OfficiatingPreparationRecord,
} from "@hooma/contracts/officiating";

type Template = OfficiatingPreparation["templates"][number];

export function matchRuleTemplates(context: {
  privateFixtureId?: string;
  playEventId?: string;
  competition?: "KNOCKOUT" | "LEAGUE";
}): Template[] {
  const resolution = context.playEventId
    ? "NO_OFFICIAL_RESULT"
    : context.competition === "KNOCKOUT"
      ? "KNOCKOUT"
      : "DRAW_ALLOWED";
  const standard: Template = {
    template: "STANDARD",
    periodSeconds: 2700,
    halfTimeMinutes: 0,
    clockMode: "CONTINUOUS",
    resolution,
  };
  return context.privateFixtureId
    ? [
        standard,
        { ...standard, template: "SHORT", periodSeconds: 1500, halfTimeMinutes: 5 },
        { ...standard, template: "TRAINING", periodSeconds: 600, halfTimeMinutes: 0 },
      ]
    : [standard];
}

export function actualToss(
  input: Pick<OfficiatingPreparationRecord, "winner" | "choice" | "winnerAttacks">,
): NonNullable<OfficiatingPreparation["toss"]> | null {
  const { winner, choice, winnerAttacks } = input;
  if (!winner || !choice || !winnerAttacks) return null;
  const otherEnd = winnerAttacks === "LEFT" ? "RIGHT" : "LEFT";
  const HOME = winner === "HOME" ? winnerAttacks : otherEnd;
  const AWAY = winner === "AWAY" ? winnerAttacks : otherEnd;
  const firstKickoff = choice === "KICKOFF" ? winner : winner === "HOME" ? "AWAY" : "HOME";
  return {
    winner,
    choice,
    winnerAttacks,
    firstHalf: { HOME, AWAY },
    secondHalf: { HOME: AWAY, AWAY: HOME },
    firstKickoff,
    secondKickoff: firstKickoff === "HOME" ? "AWAY" : "HOME",
  };
}
