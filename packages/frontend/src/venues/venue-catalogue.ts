import { VENUE_ACTIVITY_CATALOG, type VenueKind, type VenueOption } from "@hooma/contracts/venues";
import type { VenuesText } from "./use-venues-text";

export const venueKinds = ["RENTAL", "GYM", "CLASS"] as const;
export const venueUnits = [
  "SESSION",
  "DAY_PASS",
  "VISIT_PACK",
  "MEMBERSHIP",
  "NIGHT",
  "CAMP",
] as const;
export const venuePayments = ["CASH", "PAY_BY_PHONE", "PAY_ON_SITE"] as const;
export const venueWeekdays = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
export type VenueCatalogueText = (value: string) => string;

export function listingActivity(
  listing: { activityId: string; customActivity?: string | undefined },
  catalogText: VenueCatalogueText,
) {
  if (listing.customActivity) return listing.customActivity;
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === listing.activityId);
  return activity ? catalogText(activity.label) : "";
}

export function kindTitle(kind: VenueKind, t: VenuesText) {
  return t(kind === "RENTAL" ? "rentals" : kind === "GYM" ? "gym" : "classes");
}

export function optionTitle(option: VenueOption, t: VenuesText) {
  const access = option.unit === "VISIT_PACK" || option.unit === "MEMBERSHIP";
  return [
    option.name,
    t(option.unit),
    ...(option.unit === "VISIT_PACK" && option.includedVisits
      ? [t("packVisits", { count: option.includedVisits })]
      : []),
    ...(access ? [t("validDays", { count: option.durationMinutes / 1440 })] : []),
  ].join(" · ");
}
