import type { RideOfferStatus } from "@hooma/contracts/rides";
import { useHoomaTranslation } from "@hooma/ui";
import english from "@hooma/ui/ride-english";

export type RideTextKey = keyof typeof english;
export type RideText = (
  key: RideTextKey,
  variables?: Readonly<Record<string, string | number>>,
) => string;

export const rideOfferStatusKey = {
  OPEN: "statusOpen",
  FULL: "statusFull",
  DEPARTED: "statusDeparted",
  CANCELLED: "statusCancelled",
  EXPIRED: "statusExpired",
  COMPLETED: "statusCompleted",
} as const satisfies Record<RideOfferStatus, RideTextKey>;

export function useRideText() {
  const { t, language } = useHoomaTranslation("ride");
  const copy: RideText = (key, variables) => t(key, { ...variables, defaultValue: english[key] });
  return { t: copy, language };
}
