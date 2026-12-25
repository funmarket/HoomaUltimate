import type { ArenaAthleteLevel, ArenaPassport } from "@hooma/contracts/arena-passport";

export const LEVELS: readonly { readonly value: ArenaAthleteLevel; readonly label: string }[] = [
  { value: "BEGINNER", label: "Beginner" },
  { value: "RECREATIONAL", label: "Recreational" },
  { value: "COMPETITIVE", label: "Competitive" },
  { value: "PROFESSIONAL", label: "Professional" },
];
export const levelLabel = (level: ArenaAthleteLevel) =>
  LEVELS.find(({ value }) => value === level)!.label;

/** "172 cm · 61 kg", or nothing. */
export const measurementsText = ({
  heightCm,
  weightKg,
}: Pick<ArenaPassport, "heightCm" | "weightKg">) =>
  [heightCm && `${heightCm} cm`, weightKg && `${weightKg} kg`].filter(Boolean).join(" · ");
