import type { AthletesSport } from "@hooma/contracts/athletes";
import { sportLabel } from "../athletes/sports";

/** What Arena calls a sport, short enough for a chip and a card. */
const SHORT: Partial<Record<AthletesSport, string>> = {
  RUNNING: "Run",
  CYCLING: "Bike",
  SWIMMING: "Swim",
  GYM_FITNESS: "Gym",
};
export const arenaSport = (sport: AthletesSport) => SHORT[sport] ?? sportLabel(sport);

/** The sports two athletes can meet in, in the order Arena shows them. */
export const CHALLENGE_SPORTS: readonly AthletesSport[] = [
  "BOXING",
  "MMA",
  "RUNNING",
  "CYCLING",
  "SWIMMING",
  "TENNIS",
  "GYM_FITNESS",
  "DANCE",
];
