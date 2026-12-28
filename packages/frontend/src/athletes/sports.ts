import type { AthletesSport } from "@hooma/contracts/athletes";
export const sports: readonly { value: AthletesSport; label: string }[] = [
  { value: "CYCLING", label: "Cycling" },
  { value: "RUNNING", label: "Running" },
  { value: "SWIMMING", label: "Swimming" },
  { value: "FOOTBALL", label: "Football" },
  { value: "BASKETBALL", label: "Basketball" },
  { value: "TENNIS", label: "Tennis" },
  { value: "PADEL", label: "Padel" },
  { value: "BADMINTON", label: "Badminton" },
  { value: "HANDBALL", label: "Handball" },
  { value: "GYM_FITNESS", label: "Gym/Fitness" },
  { value: "BOXING", label: "Boxing" },
  { value: "MMA", label: "MMA" },
  { value: "DANCE", label: "Dance" },
  { value: "ESPORTS", label: "Esports" },
  { value: "OTHER", label: "Other" },
];

export function sportLabel(value: AthletesSport): string {
  return sports.find((sport) => sport.value === value)?.label ?? value;
}
