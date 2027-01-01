import { VENUE_ACTIVITY_CATALOG, VENUE_CUSTOM_ACTIVITY_FIELDS } from "@hooma/contracts/venues";
import type { VenueListingInput } from "@hooma/contracts/venues";
import { AppError } from "../../../http/errors/app-error.js";

export function catalogueMatches(query: string) {
  const search = query.toLocaleLowerCase();
  return VENUE_ACTIVITY_CATALOG.filter(({ label, aliases }) =>
    [label, ...aliases ?? []].some((term) => term.toLocaleLowerCase().includes(search)),
  ).map(({ id }) => id);
}

export function catalogueCategory(category: string) {
  return VENUE_ACTIVITY_CATALOG.filter((activity) => activity.category === category).map(({ id }) => id);
}

export function validateVenueActivity(listing: VenueListingInput) {
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id, kind }) =>
    id === listing.activityId && kind === listing.kind,
  );
  const custom = listing.activityId === "custom" && Boolean(listing.customActivity);
  if ((!activity && !custom) || activity?.gymProgramOnly || (activity && (listing.customActivity || listing.customCategory))) {
    throw new AppError(400, "VENUE_INVALID_ACTIVITY", "Select an activity for this listing type");
  }

  const fields = activity?.fields ?? VENUE_CUSTOM_ACTIVITY_FIELDS[listing.kind];
  // Global wizard capabilities and the typed activity fields are kept separate from booking settings.
  for (const field of fields) {
    const value = listing.attributes[field.id];
    if (value === undefined) continue;
    const option = (item: unknown) => typeof item === "string" && Boolean(field.options?.includes(item));
    const valid = {
      text: () => typeof value === "string",
      number: () => typeof value === "number" && (field.min === undefined || value >= field.min) &&
        (field.max === undefined || value <= field.max),
      boolean: () => typeof value === "boolean",
      select: () => option(value),
      multi: () => Array.isArray(value) && value.length === new Set(value).size && value.every(option),
    }[field.type]();
    if (!valid) throw new AppError(400, "VENUE_INVALID_ACTIVITY", "Check the activity-specific fields");
  }
}
