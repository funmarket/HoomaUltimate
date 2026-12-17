import { randomUUID } from "node:crypto";
import type { OfficiatingPeriod, OfficiatingPreparationInput } from "@hooma/contracts/officiating";

export function preparationCommand(
  expectedRevision: number,
  values: Partial<OfficiatingPreparationInput> = {},
): OfficiatingPeriod {
  return {
    command: "SAVE_PREPARATION",
    expectedRevision,
    preparation: {
      key: randomUUID(),
      template: "STANDARD",
      winner: "HOME",
      choice: "KICKOFF",
      winnerAttacks: "RIGHT",
      ...values,
    },
  };
}
