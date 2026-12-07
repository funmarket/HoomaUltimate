import { z } from "zod";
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
      names: z.object({
        local: locationText.optional(),
        ar: locationText.optional(),
        fr: locationText.optional(),
        en: locationText.optional(),
      }),
      address: z.object({
        road: locationText.optional(),
        locality: locationText.optional(),
        region: locationText.optional(),
        postcode: locationText.optional(),
        country: locationText.optional(),
      }),
    })
    .optional(),
});

export type GeocodedLocation = Readonly<z.infer<typeof geocodedLocationSchema>>;

export const canonicalPlaceLocationSchema = geocodedLocationSchema.omit({ external: true }).extend({
  canonicalPlace: z.object({ id: z.string().min(1), name: locationText }).strict(),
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
