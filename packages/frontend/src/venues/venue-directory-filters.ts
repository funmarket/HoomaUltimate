import { VENUE_ACTIVITY_CATALOG } from "@hooma/contracts/venues";
import { venueKinds } from "./venue-catalogue";

/** A discovery URL may not apply filters the current kind and category cannot display. */
export function resolveVenueDirectoryFilters(params: URLSearchParams) {
  const kind = venueKinds.find((value) => value === params.get("kind")) ?? "RENTAL";
  const activities = VENUE_ACTIVITY_CATALOG.filter(
    (entry) => entry.kind === kind && (!entry.gymProgramOnly || entry.gymProgram),
  );
  const group = activities.find((entry) => entry.category === params.get("category"))?.category;
  const activity = group
    ? activities.find((entry) => entry.category === group && entry.id === params.get("activityId"))
    : undefined;
  const query = params.get("q")?.trim().slice(0, 160) || undefined;
  return { kind, activities, group, activity, query };
}
