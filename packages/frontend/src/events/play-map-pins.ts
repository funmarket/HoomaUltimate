import type { PublicEvent } from "@hooma/contracts/events";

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
