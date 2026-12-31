import { z } from "zod";
import { countryCodeSchema } from "./countries.js";
import type { GeoJsonPosition } from "./geolocation/coordinates.js";

export const locationSearchInputSchema = z
  .object({ query: z.string().trim().min(1).max(200) })
  .strict();

export const locationReverseInputSchema = z
  .object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  })
  .strict();

export const labeledGeographicPointSchema = locationReverseInputSchema.extend({
  label: z.string().trim().min(1).max(240),
});

export type LabeledGeographicPoint = Readonly<z.infer<typeof labeledGeographicPointSchema>>;

export type DirectionsVenue = {
  readonly coordinates: Pick<LabeledGeographicPoint, "latitude" | "longitude">;
  readonly label: string;
  readonly address: string;
  readonly routingAvailable: boolean;
};

export const drivingDirectionsInputSchema = z
  .object({ origin: locationReverseInputSchema })
  .strict();

const locationText = z.string().trim().min(1).max(300);

/** BCP 47-style language tag as it appears in OSM `name:<tag>` keys (for example `es`, `pt-BR`, `zh-Hans`). */
export const locationLanguageTagSchema = z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/);

/** Upper bound on language variants kept per place; the geocoder may return many more. */
export const maxLocationNameLanguages = 12;

export const geocodedLocationSchema = locationReverseInputSchema.extend({
  label: z.string().trim().min(1),
  external: z
    .object({
      provider: z.literal("openstreetmap"),
      reference: z
        .string()
        .regex(/^(node|way|relation)\/[1-9]\d*$/)
        .optional(),
      category: locationText.optional(),
      type: locationText.optional(),
      /** `local` is the place's own name; every other key is a language tag (open set, not a fixed list). */
      names: z
        .record(z.union([z.literal("local"), locationLanguageTagSchema]), locationText)
        .refine((names) => Object.keys(names).length <= maxLocationNameLanguages + 1, {
          message: "Too many name languages",
        }),
      address: z.object({
        road: locationText.optional(),
        locality: locationText.optional(),
        region: locationText.optional(),
        postcode: locationText.optional(),
        neighborhood: locationText.optional(),
        country: locationText.optional(),
        countryCode: countryCodeSchema.optional(),
      }),
    })
    .optional(),
});

export type GeocodedLocation = Readonly<z.infer<typeof geocodedLocationSchema>>;

export const canonicalPlaceLocationSchema = geocodedLocationSchema.omit({ external: true }).extend({
  canonicalPlace: z
    .object({
      id: z.string().min(1),
      name: locationText,
      city: locationText.nullable().optional(),
      countryCode: countryCodeSchema.nullable().optional(),
      houma: locationText.nullable().optional(),
    })
    .strict(),
});

export type CanonicalPlaceLocation = Readonly<z.infer<typeof canonicalPlaceLocationSchema>>;
export type GeographicLocationCandidate = GeocodedLocation | CanonicalPlaceLocation;

export type DrivingRoute = {
  readonly distanceMeters: number;
  readonly durationSeconds: number;
  readonly geometry: {
    readonly type: "LineString";
    readonly coordinates: readonly Readonly<GeoJsonPosition>[];
  };
  readonly calculatedAt: number;
};

export type DrivingDirectionsResult =
  | { readonly ok: true; readonly route: DrivingRoute }
  | { readonly ok: false; readonly reason: "UNAVAILABLE" | "NO_ROUTE" };
