import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";

export type Track = readonly (readonly GeographicCoordinates[])[];

export function trackEnds(segments: Track) {
  const points = segments.flat();
  return { points, start: points[0], finish: points.at(-1) };
}
