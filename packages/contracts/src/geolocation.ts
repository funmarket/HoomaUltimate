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

export type GeocodedLocation = {
  readonly label: string;
  readonly latitude: number;
  readonly longitude: number;
};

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
