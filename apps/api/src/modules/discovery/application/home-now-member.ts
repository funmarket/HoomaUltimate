import type { DiscoveryNowItem } from "@hooma/contracts/discovery";
import type { PlayShareGroup } from "@hooma/contracts/events";
import type { ArenaChallengeService } from "../../arena/application/arena-challenge.service.js";
import type { EventService } from "../../events/application/event.service.js";
import type { PitchShareTargetService } from "../../pitch/application/pitch-share-target.service.js";
import type { RideService } from "../../rides/application/ride.service.js";
import {
  HOME_NOW_SOURCE_LIMIT,
  homeNowCard,
  homeRideOfferCover,
  liveUntil,
} from "./home-now-card.js";

type NamedGroup = PlayShareGroup & { readonly name: string };

export type HomeMemberReaders = {
  groups(userId: string): Promise<readonly NamedGroup[]>;
  events: Pick<EventService, "listSharedPlayBoard">;
  pitch: Pick<PitchShareTargetService, "listBoardCardEntries">;
  rides: Pick<RideService, "listCommunityBoardRequests">;
  arena: Pick<ArenaChallengeService, "listMine">;
};

const id = encodeURIComponent;

/** At most three group reads run at a time; the public Home path never invokes this reader. */
export async function readMemberHome(readers: HomeMemberReaders, viewer: string, now: Date) {
  const [groups, arena] = await Promise.allSettled([
    readers.groups(viewer),
    readers.arena.listMine(viewer),
  ]);
  const items: DiscoveryNowItem[] = [];
  let partial = groups.status === "rejected" || arena.status === "rejected";
  if (arena.status === "fulfilled") {
    for (const item of arena.value.items) {
      if (
        item.status !== "ACCEPTED" &&
        item.status !== "RESULT_PENDING" &&
        !(item.status === "PENDING" && liveUntil(item.expiresAt, now))
      )
        continue;
      items.push(
        homeNowCard({
          sourceDomain: "ARENA",
          activityType: "ARENA_CHALLENGE",
          sourceId: item.id,
          title: `${item.challenger.nickname ?? item.challenger.displayName} vs ${item.challenged.nickname ?? item.challenged.displayName}`,
          href: "/gamers",
          occurredAt: item.respondedAt ?? item.createdAt,
          ...(item.status === "PENDING" ? { displayUntil: item.expiresAt } : {}),
        }),
      );
    }
  }
  if (groups.status === "rejected") return { items, partial };
  const seenBookings = new Set<string>();
  for (const group of groups.value) {
    const type = group.kind === "HOOMA" ? "COMMUNITY" : "ATHLETES";
    const ctx = { communityId: group.targetId, communityName: group.name, city: null, houma: null };
    const [play, pitch, ride] = await Promise.allSettled([
      readers.events.listSharedPlayBoard(viewer, group),
      readers.pitch.listBoardCardEntries(viewer, type, group.targetId),
      readers.rides.listCommunityBoardRequests(
        viewer,
        group.targetId,
        HOME_NOW_SOURCE_LIMIT,
        group.kind,
      ),
    ]);
    partial ||= [play, pitch, ride].some((result) => result.status === "rejected");
    if (play.status === "fulfilled") {
      for (const item of play.value) {
        if (!liveUntil(item.startsAt, now)) continue;
        items.push(
          homeNowCard({
            sourceDomain: "EVENTS",
            activityType: "PLAY_EVENT",
            sourceId: item.id,
            href: `/events/${id(item.id)}`,
            title: item.title,
            context: ctx,
            startsAt: item.startsAt,
            displayUntil: item.startsAt,
            timeZone: item.timezone,
            coverUrl: item.coverUrl ?? null,
            ...(item.venueLabel
              ? { publicVenue: { name: item.venueLabel, point: null, coverUrl: null } }
              : {}),
          }),
        );
      }
    }
    if (pitch.status === "fulfilled") {
      for (const { bookingKey, card: item } of pitch.value) {
        if (seenBookings.has(bookingKey) || !liveUntil(item.startsAt, now)) continue;
        seenBookings.add(bookingKey);
        items.push(
          homeNowCard({
            sourceDomain: "PITCH",
            activityType: "PITCH_RENTAL",
            sourceId: item.cardId,
            href: `/pitch/${id(item.placeId)}`,
            title: item.fieldName,
            startsAt: item.startsAt,
            endsAt: item.endsAt,
            displayUntil: item.startsAt,
            timeZone: item.timeZone,
            context: ctx,
            publicVenue: { name: item.placeName, point: null, coverUrl: item.coverUrl },
            // Awaiting-confirmation cards must not announce the slot as booked.
            sourceLabel: item.state,
          }),
        );
      }
    }
    if (ride.status === "fulfilled") {
      for (const item of ride.value.items) {
        if (!liveUntil(item.expiresAt, now)) continue;
        items.push(
          homeNowCard({
            sourceDomain: "RIDES",
            activityType: "RIDE_NEEDED",
            sourceId: item.id,
            title: item.destinationLabel,
            href: `/rides/requests/${id(item.id)}?community=${id(group.targetId)}${group.kind === "ATHLETES" ? "&kind=ATHLETES" : ""}`,
            startsAt: item.desiredDepartureAt,
            displayUntil: item.expiresAt,
            context: { ...ctx, houma: item.pickupAreaLabel },
            fact: { kind: "PASSENGERS", count: item.passengerCount },
          }),
        );
      }
      for (const item of "offers" in ride.value ? ride.value.offers : []) {
        if (!liveUntil(item.departureAt, now) || item.availableSeats < 1) continue;
        items.push(
          homeNowCard({
            sourceDomain: "RIDES",
            activityType: "RIDE_OFFERED",
            sourceId: item.id,
            title: item.destinationLabel,
            href: `/rides/offers/${id(item.id)}`,
            startsAt: item.departureAt,
            displayUntil: item.departureAt,
            context: { ...ctx, houma: item.originAreaLabel },
            ...homeRideOfferCover(item.id, item.hasVehiclePhoto),
            fact: { kind: "SEATS", count: item.availableSeats },
          }),
        );
      }
    }
  }
  return { items, partial };
}
