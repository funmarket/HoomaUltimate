import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_ACTIVITY_CATEGORIES,
  VENUE_GYM_PROGRAM_IDS,
  venueActivityFields,
  venueSaleUnits,
  venueSearchTerm,
} from "@hooma/contracts/venues";
import type { VenueListingInput } from "@hooma/contracts/venues";
import { VenueError } from "./venue-error.js";

export function catalogueMatches(query: string) {
  const search = venueSearchTerm(query);
  return VENUE_ACTIVITY_CATALOG.filter(({ label, aliases }) =>
    [label, ...(aliases ?? [])].some((term) => venueSearchTerm(term).includes(search)),
  ).map(({ id }) => id);
}

export function catalogueCategory(category: string) {
  return VENUE_ACTIVITY_CATALOG.filter((activity) => activity.category === category).map(
    ({ id }) => id,
  );
}

export function validateVenueActivity(listing: VenueListingInput) {
  const activity = VENUE_ACTIVITY_CATALOG.find(
    ({ id, kind }) => id === listing.activityId && kind === listing.kind,
  );
  const custom =
    listing.activityId === "custom" &&
    Boolean(
      listing.customActivity &&
      listing.customCategory &&
      Object.hasOwn(VENUE_ACTIVITY_CATEGORIES, listing.customCategory),
    );
  if (
    (!activity && !custom) ||
    activity?.gymProgramOnly ||
    (activity && (listing.customActivity || listing.customCategory))
  ) {
    throw new VenueError(400, "VENUE_INVALID_ACTIVITY", "Select an activity for this listing type");
  }

  const programs = listing.attributes["gym-programs"];
  const customProgram = listing.attributes["custom-gym-program"];
  if (
    (programs !== undefined &&
      (listing.kind !== "GYM" ||
        !Array.isArray(programs) ||
        new Set(programs).size !== programs.length ||
        programs.some((id) => !VENUE_GYM_PROGRAM_IDS.has(id)))) ||
    (customProgram !== undefined && (listing.kind !== "GYM" || typeof customProgram !== "string"))
  ) {
    throw new VenueError(400, "VENUE_INVALID_ACTIVITY", "Check the gym programs");
  }
  const allowed = venueSaleUnits(listing.kind, activity, listing.attributes["class-format"]);
  if (
    listing.options.some(({ catalogueUnit }) => !allowed.some((unit) => unit === catalogueUnit))
  ) {
    throw new VenueError(400, "VENUE_INVALID_ACTIVITY", "Select an eligible booking unit");
  }
  const fields = venueActivityFields(listing, activity);
  const accepted = new Set(fields.map(({ id }) => id));
  const scheduleType = listing.attributes["schedule-type"];
  if (
    listing.kind === "CLASS" &&
    (scheduleType === "Recurring weekly" || scheduleType === "One-off event")
  ) {
    const date = listing.attributes["class-start-date"];
    const time = listing.attributes["class-start-time"];
    if (
      typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      typeof time !== "string" ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
    )
      throw new VenueError(
        400,
        "VENUE_INVALID_ACTIVITY",
        "Choose the first class date and start time",
      );
    accepted.add("class-start-date");
    accepted.add("class-start-time");
  }
  if (typeof listing.attributes["weather-dependent"] === "boolean")
    accepted.add("weather-dependent");
  if (listing.kind === "GYM") {
    accepted.add("gym-programs");
    accepted.add("custom-gym-program");
    if (
      typeof customProgram === "string" &&
      typeof listing.attributes["custom-gym-program-description"] === "string"
    )
      accepted.add("custom-gym-program-description");
    const legacyVisits = listing.attributes["visits-per-pack"];
    if (legacyVisits !== undefined) {
      const packs = listing.options.filter(({ unit }) => unit === "VISIT_PACK");
      if (!packs.length || packs.some(({ includedVisits }) => includedVisits !== legacyVisits))
        throw new VenueError(
          400,
          "VENUE_INVALID_ACTIVITY",
          "Use the visit count on each pack offer",
        );
      delete listing.attributes["visits-per-pack"];
    }
  }
  if (custom && typeof listing.attributes["custom-description"] === "string")
    accepted.add("custom-description");
  if (Object.keys(listing.attributes).some((key) => !accepted.has(key))) {
    throw new VenueError(
      400,
      "VENUE_INVALID_ACTIVITY",
      "Remove fields that do not apply to this activity",
    );
  }
  // Global wizard capabilities and the typed activity fields are kept separate from booking settings.
  for (const field of fields) {
    const value = listing.attributes[field.id];
    if (value === undefined || (Array.isArray(value) && !value.length)) {
      if (field.required)
        throw new VenueError(
          400,
          "VENUE_INVALID_ACTIVITY",
          "Complete the required activity fields",
        );
      continue;
    }
    const option = (item: unknown) =>
      typeof item === "string" && Boolean(field.options?.includes(item));
    const valid = {
      text: () =>
        typeof value === "string" &&
        (field.format !== "time" || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)),
      number: () =>
        typeof value === "number" &&
        (field.min === undefined || value >= field.min) &&
        (field.max === undefined || value <= field.max),
      boolean: () => typeof value === "boolean",
      select: () => option(value),
      multi: () =>
        Array.isArray(value) && value.length === new Set(value).size && value.every(option),
    }[field.type]();
    if (!valid)
      throw new VenueError(400, "VENUE_INVALID_ACTIVITY", "Check the activity-specific fields");
  }
}
