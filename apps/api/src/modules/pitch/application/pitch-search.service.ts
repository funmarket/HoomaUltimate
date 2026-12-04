import {
  pitchAvailabilitySearchQuerySchema,
  type PitchAvailabilitySearchQuery,
  type PitchAvailabilitySearchResult,
} from "@hooma/contracts/pitch";
import {
  expandPitchScheduleInterval,
  pitchIntervalsOverlap,
  pitchWeekdayForVenueDate,
} from "@hooma/domain/pitch";
import { resolvePitchRate } from "@hooma/domain/pitch";
import type { PitchSearchRateRule, PitchSearchRepository } from "./pitch-search.repository.js";

function minuteOfDay(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour! * 60 + minute!;
}

function timeLabel(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function distanceKm(
  from: { readonly latitude: number; readonly longitude: number },
  to: { readonly latitude: number; readonly longitude: number },
): number {
  const radians = (degree: number) => (degree * Math.PI) / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export class PitchSearchService {
  constructor(
    private readonly repository: PitchSearchRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async search(input: PitchAvailabilitySearchQuery): Promise<PitchAvailabilitySearchResult> {
    const parsed = pitchAvailabilitySearchQuerySchema.parse(input);
    const now = this.now();
    const weekday = pitchWeekdayForVenueDate(parsed.date);
    if (!weekday) return { items: [], nextCursor: null };
    const read = await this.repository.withReadSnapshot(async (snapshot) => {
      const page = await snapshot.listCandidates(parsed);
      const candidates = page.items;
      if (!candidates.length) return null;

      const resourceIds = candidates.map(({ resourceId }) => resourceId);
      const dayRanges = candidates.flatMap((candidate) => {
        const range = expandPitchScheduleInterval({
          venueDate: parsed.date,
          startMinute: 0,
          endMinute: 1440,
          timeZone: candidate.timeZone,
        });
        return range ? [{ resourceId: candidate.resourceId, ...range }] : [];
      });
      const rangeStartsAt = dayRanges.length
        ? new Date(Math.min(...dayRanges.map(({ startsAt }) => startsAt.getTime())))
        : null;
      const rangeEndsAt = dayRanges.length
        ? new Date(Math.max(...dayRanges.map(({ endsAt }) => endsAt.getTime())))
        : null;
      const [schedules, blocks, bookings, rateRules] = await Promise.all([
        snapshot.listSchedules(resourceIds, weekday),
        rangeStartsAt && rangeEndsAt
          ? snapshot.listActiveBlocks(resourceIds, rangeStartsAt, rangeEndsAt)
          : Promise.resolve([]),
        rangeStartsAt && rangeEndsAt
          ? snapshot.listActiveBookings(resourceIds, rangeStartsAt, rangeEndsAt)
          : Promise.resolve([]),
        snapshot.listRateRules(resourceIds),
      ]);
      return { page, candidates, schedules, blocks, bookings, rateRules };
    });
    if (!read) return { items: [], nextCursor: null };
    const { page, candidates, schedules, blocks, bookings, rateRules } = read;
    const scheduleByResource = groupByResource(schedules);
    const blocksByResource = groupByResource(blocks);
    const bookingsByResource = groupByResource(bookings);
    const ratesByResource = groupByResource(rateRules);
    const requestedWindowByTimeZone = new Map<
      string,
      { readonly startsAt: Date; readonly endsAt: Date } | null
    >();

    const items: PitchAvailabilitySearchResult["items"][number][] = [];
    for (const candidate of candidates) {
      if (!candidate.countryCode) continue;
      if (!withinRadius(parsed, candidate.place.latitude, candidate.place.longitude)) continue;
      if (candidate.baseRateMinor === null || candidate.currency === null) continue;
      if (!scheduleByResource.has(candidate.resourceId)) continue;

      let requestedWindow: { readonly startsAt: Date; readonly endsAt: Date } | null = null;
      if (parsed.fromTime && parsed.toTime) {
        if (!requestedWindowByTimeZone.has(candidate.timeZone)) {
          requestedWindowByTimeZone.set(
            candidate.timeZone,
            expandPitchScheduleInterval({
              venueDate: parsed.date,
              startMinute: minuteOfDay(parsed.fromTime),
              endMinute: minuteOfDay(parsed.toTime),
              timeZone: candidate.timeZone,
            }),
          );
        }
        requestedWindow = requestedWindowByTimeZone.get(candidate.timeZone) ?? null;
        if (!requestedWindow) continue;
      }

      const candidateRates = (ratesByResource.get(candidate.resourceId) ??
        []) as readonly PitchSearchRateRule[];
      for (const schedule of scheduleByResource.get(candidate.resourceId) ?? []) {
        for (
          let startMinute = schedule.startMinute;
          startMinute + candidate.slotDurationMinutes <= schedule.endMinute;
          startMinute += candidate.slotDurationMinutes
        ) {
          const endMinute = startMinute + candidate.slotDurationMinutes;
          const interval = expandPitchScheduleInterval({
            venueDate: parsed.date,
            startMinute,
            endMinute,
            timeZone: candidate.timeZone,
          });
          if (!interval) continue;
          if (interval.startsAt <= now) continue;
          if (
            requestedWindow &&
            (interval.startsAt < requestedWindow.startsAt ||
              interval.endsAt > requestedWindow.endsAt)
          ) {
            continue;
          }
          if (
            (bookingsByResource.get(candidate.resourceId) ?? []).some((booking) =>
              pitchIntervalsOverlap(
                interval.startsAt,
                interval.endsAt,
                booking.startsAt,
                booking.endsAt,
              ),
            )
          ) {
            continue;
          }
          if (
            (blocksByResource.get(candidate.resourceId) ?? []).some((block) =>
              pitchIntervalsOverlap(
                interval.startsAt,
                interval.endsAt,
                block.startsAt,
                block.endsAt,
              ),
            )
          ) {
            continue;
          }
          const hourlyRateMinor = resolvePitchRate({
            baseRateMinor: candidate.baseRateMinor,
            rules: candidateRates,
            weekday,
            localMinute: startMinute,
          });
          if (hourlyRateMinor === null) continue;
          items.push({
            resourceId: candidate.resourceId,
            resourceName: candidate.resourceName,
            format: candidate.format as PitchAvailabilitySearchResult["items"][number]["format"],
            surfaceType:
              candidate.surfaceType as PitchAvailabilitySearchResult["items"][number]["surfaceType"],
            environment:
              candidate.environment as PitchAvailabilitySearchResult["items"][number]["environment"],
            floodlit: candidate.floodlit,
            slotDurationMinutes: candidate.slotDurationMinutes,
            startsAt: interval.startsAt.toISOString(),
            endsAt: interval.endsAt.toISOString(),
            localStart: timeLabel(startMinute),
            localEnd: timeLabel(endMinute),
            timeZone: candidate.timeZone,
            hourlyRateMinor,
            currency: candidate.currency,
            place: candidate.place,
          });
        }
      }
    }

    items.sort(
      (left, right) =>
        left.startsAt.localeCompare(right.startsAt) ||
        left.place.id.localeCompare(right.place.id) ||
        left.resourceId.localeCompare(right.resourceId),
    );
    const lastCandidate = candidates[candidates.length - 1];
    return {
      items,
      nextCursor: page.hasMore && lastCandidate ? lastCandidate.resourceId : null,
    };
  }
}

function groupByResource<T extends { readonly resourceId: string }>(
  items: readonly T[],
): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const item of items) {
    const grouped = result.get(item.resourceId) ?? [];
    grouped.push(item);
    result.set(item.resourceId, grouped);
  }
  return result;
}

function withinRadius(
  query: PitchAvailabilitySearchQuery,
  latitude: number | null,
  longitude: number | null,
): boolean {
  if (query.lat === undefined || query.lng === undefined || query.radiusKm === undefined)
    return true;
  if (latitude === null || longitude === null) return false;
  return (
    distanceKm({ latitude: query.lat, longitude: query.lng }, { latitude, longitude }) <=
    query.radiusKm
  );
}
