import type { PublicEvent } from "@hooma/contracts/events";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { nearestFirst } from "@hooma/contracts/geolocation/nearby";

export type MatchPin = {
  readonly key: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly approximate: boolean;
  readonly matches: PublicEvent[];
};

/** One pin per spot; an area or city point never merges with a pitch's own point. */
export function groupMatchPins(matches: readonly PublicEvent[]): MatchPin[] {
  const pins = new Map<string, MatchPin>();
  for (const match of matches) {
    const at = match.mapLocation;
    if (!at) continue;
    const key = `${at.latitude.toFixed(5)},${at.longitude.toFixed(5)},${at.approximate}`;
    const pin = pins.get(key);
    if (pin) pin.matches.push(match);
    else pins.set(key, { key, ...at, matches: [match] });
  }
  return [...pins.values()];
}

/** What the map opens on: you and the closest pins, or every pin when your location is unknown. */
export function pointsToShow(
  pins: readonly GeographicCoordinates[],
  from: GeographicCoordinates | null,
): readonly GeographicCoordinates[] {
  if (!from) return pins;
  const origin = { lat: from.latitude, lng: from.longitude };
  return [from, ...nearestFirst(pins, origin, (pin) => pin).slice(0, 3)];
}
