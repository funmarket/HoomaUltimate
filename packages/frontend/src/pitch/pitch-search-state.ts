import {
  pitchAvailabilitySearchQuerySchema,
  type PitchAvailabilitySearchQuery,
} from "@hooma/contracts/pitch";

export type PitchSearchFilters = Pick<
  PitchAvailabilitySearchQuery,
  | "placeId"
  | "submissionOrigin"
  | "q"
  | "city"
  | "houma"
  | "format"
  | "surfaceType"
  | "environment"
  | "date"
  | "fromTime"
  | "toTime"
>;

const SEARCH_KEYS = [
  "placeId",
  "submissionOrigin",
  "q",
  "city",
  "houma",
  "format",
  "surfaceType",
  "environment",
  "date",
  "fromTime",
  "toTime",
] as const;

export function parsePitchSearchFilters(search: string, fallbackDate: string): PitchSearchFilters {
  const params = new URLSearchParams(search);
  const input = Object.fromEntries(
    SEARCH_KEYS.flatMap((key) => {
      const value = params.get(key);
      return value === null || value === "" ? [] : [[key, value]];
    }),
  );
  const parsed = pitchAvailabilitySearchQuerySchema.safeParse({
    ...input,
    date: input.date ?? fallbackDate,
  });
  if (!parsed.success) return { date: fallbackDate };
  const {
    placeId,
    submissionOrigin,
    q,
    city,
    houma,
    format,
    surfaceType,
    environment,
    date,
    fromTime,
    toTime,
  } = parsed.data;
  return {
    ...(placeId === undefined ? {} : { placeId }),
    ...(submissionOrigin === undefined ? {} : { submissionOrigin }),
    ...(q === undefined ? {} : { q }),
    ...(city === undefined ? {} : { city }),
    ...(houma === undefined ? {} : { houma }),
    ...(format === undefined ? {} : { format }),
    ...(surfaceType === undefined ? {} : { surfaceType }),
    ...(environment === undefined ? {} : { environment }),
    date,
    ...(fromTime === undefined ? {} : { fromTime }),
    ...(toTime === undefined ? {} : { toTime }),
  };
}

export function serializePitchSearchFilters(filters: PitchSearchFilters): string {
  const params = new URLSearchParams();
  for (const key of SEARCH_KEYS) {
    const value = filters[key];
    if (value !== undefined) params.set(key, String(value));
  }
  return params.toString();
}
