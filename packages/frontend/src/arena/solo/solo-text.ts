import type { ArenaSoloKind } from "@hooma/contracts/arena-solo";

export const SOLO_KIND: Readonly<Record<ArenaSoloKind, string>> = {
  TRAINING: "Training",
  LESSON: "Lesson",
  ADVICE: "Advice",
  JAM_CYPHER: "Jam Cypher",
  OTHER: "Other",
};

export const NO_VOTES = "No votes and no result here. It doesn't change anyone's rank.";
