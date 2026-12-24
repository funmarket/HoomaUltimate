import {
  geographicDistanceKm,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";

export type Track = readonly (readonly GeographicCoordinates[])[];

export function trackEnds(segments: Track) {
  const points = segments.flat();
  return { points, start: points[0], finish: points.at(-1) };
}

/** The point at which each whole kilometre was reached. Gaps between parts are not counted. */
export function kilometrePoints(segments: Track) {
  const reached: GeographicCoordinates[] = [];
  let kilometres = 0;
  for (const part of segments)
    for (let index = 1; index < part.length; index++) {
      kilometres += geographicDistanceKm(part[index - 1]!, part[index]!);
      while (kilometres >= reached.length + 1) reached.push(part[index]!);
    }
  return reached;
}

/** Compass degrees of travel, from the last part's points at least 5 m apart. */
export function headingDegrees(segments: Track) {
  const part = segments.at(-1) ?? [];
  const here = part.at(-1);
  if (!here) return undefined;
  const from = [...part].reverse().find((point) => geographicDistanceKm(point, here) >= 0.005);
  if (!from) return undefined;
  const east = (here.longitude - from.longitude) * Math.cos((here.latitude * Math.PI) / 180);
  const north = here.latitude - from.latitude;
  return Math.round(((Math.atan2(east, north) * 180) / Math.PI + 360) % 360);
}
