import type { DiscoveryNowItem } from "@hooma/contracts/discovery";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { nearestFirst } from "@hooma/contracts/geolocation/nearby";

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
  if (!point) return visible;
  // Do not reorder an earlier start behind a later one, or use a stale/unknown position as zero.
  const groups: DiscoveryNowItem[][] = [];
  for (const item of visible) {
    const last = groups.at(-1);
    if (item.startsAt && last?.[0]?.startsAt === item.startsAt) last.push(item);
    else groups.push([item]);
  }
  return groups.flatMap((group) =>
    group.length > 1
      ? nearestFirst(
          group,
          { lat: point.latitude, lng: point.longitude },
          (item) => item.publicVenue?.point ?? null,
        )
      : group,
  );
}
