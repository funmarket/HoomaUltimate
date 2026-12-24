import {
  homeNowRailFor,
  homeNowRailOrder,
  type DiscoveryNowItem,
} from "@hooma/contracts/discovery";
import {
  isGeographicCoordinates,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import { withinRadiusNearestFirst } from "@hooma/contracts/geolocation/nearby";

const WINDOW_MS = 15 * 60_000;
const NEARBY_KM = 15;

export function homeNowCutoff(item: DiscoveryNowItem) {
  return item.displayUntil ?? (item.activityType === "PLAY_EVENT" ? item.startsAt : null);
}

export function displayHomeNow(
  items: readonly DiscoveryNowItem[],
  now: number,
  point: GeographicCoordinates | null,
): DiscoveryNowItem[] {
  const visible = items.filter((item) => {
    const cutoff = homeNowCutoff(item);
    return cutoff === null || Date.parse(cutoff) > now;
  });

  return homeNowRailOrder.flatMap((rail) => {
    const cards = visible.filter((item) => homeNowRailFor(item.activityType) === rail);
    const timed = cards
      .flatMap((item) => (item.startsAt ? [{ item, start: Date.parse(item.startsAt) }] : []))
      .sort((a, b) => a.start - b.start);
    const untimed = cards
      .filter((item) => !item.startsAt)
      .sort((a, b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? ""));

    if (!isGeographicCoordinates(point)) return [...timed.map(({ item }) => item), ...untimed];

    const ordered: DiscoveryNowItem[] = [];
    for (let first = 0; first < timed.length;) {
      const cutoff = timed[first]!.start + WINDOW_MS;
      let end = first + 1;
      while (end < timed.length && timed[end]!.start < cutoff) end++;
      const window = timed.slice(first, end).map(({ item }) => item);
      const nearby = withinRadiusNearestFirst(
        window,
        { lat: point.latitude, lng: point.longitude },
        NEARBY_KM,
        (item) => item.publicVenue?.point ?? null,
      );
      const prioritized = new Set(nearby);
      ordered.push(...nearby, ...window.filter((item) => !prioritized.has(item)));
      first = end;
    }
    return [...ordered, ...untimed];
  });
}
