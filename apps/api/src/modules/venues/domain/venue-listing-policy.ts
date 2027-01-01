import {
  saleSettings,
  venueGymAccess,
  venueClassPack,
  allowedVenueSafetyFlags,
  VENUE_SALE_UNITS,
  VENUE_AMENITIES,
  type VenueSaleUnit,
} from "@hooma/contracts/venues";
import type { VenueListingInput } from "@hooma/contracts/venues";
import { VenueError } from "./venue-error.js";
import { validateVenueActivity } from "./venue-catalogue.js";

export function normalizeVenueResourceName(name: string) {
  return name.normalize("NFKC").toLocaleLowerCase("und").trim().replace(/\s+/gu, " ");
}

function invalid(message: string): never {
  throw new VenueError(400, "VENUE_INVALID_LISTING", message);
}

export function validateVenueListing(input: VenueListingInput) {
  validateVenueActivity(input);
  if (input.safety) {
    const allowed = allowedVenueSafetyFlags(input);
    if (
      new Set(input.safety.flags).size !== input.safety.flags.length ||
      input.safety.flags.some((flag) => !allowed.includes(flag))
    )
      invalid("Select only safety options supported by this activity");
  }
  if (input.amenities.some((name) => !VENUE_AMENITIES.some((item) => item === name)))
    invalid("Unknown amenity");
  if (input.placeId === null && !input.delivery) invalid("Choose how students attend");
  if (input.delivery && (input.placeId !== null || input.kind !== "CLASS")) {
    invalid("Choose instructor delivery only for an independent class");
  }
  if (
    input.placeId === null
      ? input.kind !== "CLASS" || !input.standaloneLocation
      : input.standaloneLocation
  ) {
    invalid("Select an eligible Place or provide a time zone for a standalone class");
  }

  if (input.kind === "GYM" && input.attributes["access-window"] === "Off-peak") {
    const from = input.attributes["access-from"];
    const until = input.attributes["access-until"];
    if (typeof from !== "string" || typeof until !== "string" || from >= until)
      invalid("Set a valid off-peak access window");
  }
  const resources = new Map(input.resources.map((resource) => [resource.id, resource]));
  const resourceNames = new Set(
    input.resources.map(({ name }) => normalizeVenueResourceName(name)),
  );
  if (
    resources.size !== input.resources.length ||
    resourceNames.size !== resources.size ||
    new Set(input.options.map(({ id }) => id)).size !== input.options.length ||
    new Set(input.extras.map(({ id }) => id)).size !== input.extras.length ||
    new Set(input.paymentMethods).size !== input.paymentMethods.length
  ) {
    invalid("Listing resources, options, extras and payment methods must be distinct");
  }

  for (const option of input.options) {
    const resource = resources.get(option.resourceId);
    const key = option.catalogueUnit;
    if (!key || !Object.hasOwn(VENUE_SALE_UNITS, key)) invalid("Choose an eligible booking unit");
    const settings = saleSettings(key as VenueSaleUnit);
    if (
      option.unit !== settings.unit ||
      (key !== "CUSTOM_SLOT" &&
        key !== "MULTI_DAY" &&
        option.durationMinutes !== settings.durationMinutes) ||
      (key === "MULTI_DAY" &&
        option.durationMinutes !== Number(input.attributes["camp-days"]) * 1440) ||
      (key === "MULTI_ENTRY_PACK" && !option.includedVisits) ||
      (key !== "MULTI_ENTRY_PACK" && option.includedVisits !== undefined)
    )
      invalid("Check the duration and booking unit");
    if (
      !resource ||
      option.minQuantity > option.maxQuantity ||
      option.maxQuantity > resource.capacity
    ) {
      invalid("Each option must fit its resource capacity");
    }

    const longTerm =
      option.unit === "MEMBERSHIP" || option.unit === "VISIT_PACK" || option.unit === "DAY_PASS";
    const overnight = option.unit === "NIGHT" || option.unit === "CAMP";
    if (input.kind === "GYM" && (!venueGymAccess(option.unit) || option.minQuantity !== 1))
      invalid("Gym access is an individual pass");
    if (option.unit !== "NIGHT" && option.maxUnits > 14)
      invalid("Check the option term and consecutive unit limit");
    if (option.unit === "SESSION" && option.durationMinutes * option.maxUnits > 1440) {
      invalid("Consecutive timed sessions must fit one day");
    }
    if (
      (longTerm && option.maxUnits !== 1) ||
      (overnight &&
        (option.durationMinutes % 1440 !== 0 ||
          option.durationMinutes * option.maxUnits > (option.unit === "NIGHT" ? 30 : 14) * 1440))
    ) {
      invalid("Check the option term and consecutive unit limit");
    }
    if (!input.schedules.some((schedule) => schedule.resourceId === resource.id)) {
      invalid("Set hours for each bookable resource");
    }
  }
  if (
    input.kind === "CLASS" &&
    input.attributes["bundle-size"] &&
    !input.options.some((option) => venueClassPack(input, option))
  )
    invalid("Publish an eligible class session for the selected pack and discount");
  const scheduleType = input.attributes["schedule-type"];
  if (
    input.kind === "CLASS" &&
    (scheduleType === "Recurring weekly" || scheduleType === "One-off event")
  ) {
    const eventDate = String(input.attributes["class-start-date"]);
    const [hour, minute] = String(input.attributes["class-start-time"]).split(":").map(Number);
    const startMinute = (hour ?? 0) * 60 + (minute ?? 0);
    const weekday = (new Date(eventDate + "T12:00:00Z").getUTCDay() + 6) % 7;
    if (
      input.blackoutDates.includes(eventDate) ||
      input.resources.some(
        (resource) =>
          input.options.filter((option) => option.resourceId === resource.id).length !== 1,
      ) ||
      input.options.some(
        (option) =>
          option.maxUnits !== 1 ||
          !input.schedules.some(
            (row) =>
              row.resourceId === option.resourceId &&
              row.weekday === weekday &&
              (!row.fromDate || row.fromDate <= eventDate) &&
              (!row.throughDate || row.throughDate >= eventDate) &&
              row.startMinute <= startMinute &&
              (option.unit === "SESSION"
                ? startMinute + option.durationMinutes <= row.endMinute
                : startMinute < row.endMinute),
          ),
      )
    ) {
      invalid("Set the class start within the resource opening hours");
    }
  }
  if (input.schedules.some((schedule) => !resources.has(schedule.resourceId))) {
    invalid("Schedules must reference an existing resource");
  }
}
