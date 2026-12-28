import type { MatchLocator } from "./match-location.js";
import { attendanceSummary } from "./attendance-reliability.js";
import {
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  type EventCreateInput,
  type EventFormationInput,
  type EventUpdateInput,
} from "@hooma/contracts";
import type {
  EventDirectionsVenue,
  GroupPlayBoardMatch,
  PlayShareGroup,
  PublicEvent,
} from "@hooma/contracts/events";
import type { DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import {
  isGeographicCoordinates,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import { calculateVenueDirections } from "../../routing/application/calculate-venue-directions.js";
import type { RoutingProvider } from "../../routing/application/routing-provider.js";
import type { CommunityCoachAuthorizer } from "../../communities/application/community-coach.authorizer.js";
import type { ApprovedPitchReader } from "../../pitch/application/approved-pitch.reader.js";
import type { EventPitchBookingReader } from "./event-pitch-booking.reader.js";
import type { EventPlaceAccess } from "./event-place-access.js";
import { weeklyOccurrences } from "../domain/event-recurrence.js";
import { EventError } from "../domain/event-error.js";
import {
  eventCheckInOpensAt,
  eventAttendanceWindow,
  eventNoShowWindow,
  eventReconfirmOpensAt,
} from "../domain/event-policy.js";
import type {
  EventAccessRecord,
  EventOpenPlayListInput,
  EventPublicListInput,
  EventRepository,
  SharedPlayBoardRead,
} from "./event.repository.js";

function hasErrorCode(error: unknown, code: string): boolean {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  return (error as { readonly code?: unknown }).code === code;
}

type ManageFacts = Pick<EventAccessRecord, "createdByUserId" | "type" | "communityId">;

/** The board read guarantees OPEN/PUBLISHED visibility. Join still revalidates at mutation time. */
function sharedPlayJoinStatus(
  row: SharedPlayBoardRead,
  remainingSeats: number | null,
): GroupPlayBoardMatch["joinStatus"] {
  if (row.isCreator || row.hasEntryFee || row.viewerRsvp === "NO_SHOW") return "UNAVAILABLE";
  if (row.viewerRsvp === "CONFIRMED" || row.viewerRsvp === "ATTENDED") return "JOINED";
  if (row.viewerRsvp === "WAITLISTED") return "WAITLISTED";
  if (remainingSeats === 0) return row.waitlistEnabled ? "CAN_WAITLIST" : "UNAVAILABLE";
  return "CAN_JOIN";
}

/** A Play detail read carries the exact pin of an Other location game, or null. */
type VenuePinned = { readonly venuePin: { latitude: number; longitude: number } | null };

export class EventService {
  constructor(
    private readonly repository: EventRepository,
    private readonly communities: CommunityCoachAuthorizer,
    private readonly places: EventPlaceAccess,
    private readonly pitch?: ApprovedPitchReader,
    private readonly drivingRoutes?: RoutingProvider,
    private readonly pitchBookings?: EventPitchBookingReader,
    private readonly locate?: MatchLocator,
  ) {}

  listPlayShareTargets(userId: string) {
    return this.repository.listPlayShareTargets(userId);
  }

  listSharedPlay(userId: string, group: PlayShareGroup) {
    return this.repository.listSharedPlay(userId, group, new Date());
  }

  async listSharedPlayBoard(
    userId: string,
    group: PlayShareGroup,
    placement?: "HOME",
  ): Promise<GroupPlayBoardMatch[]> {
    const rows = await this.repository.listSharedPlayBoard(userId, group, new Date(), placement);
    return rows.map((row) => {
      const remainingSeats =
        row.capacity === null ? null : Math.max(0, row.capacity - row.occupiedSeats);
      return {
        ...row.match,
        availability:
          remainingSeats === null ? { kind: "UNCAPPED" } : { kind: "LIMITED", remainingSeats },
        joinStatus: sharedPlayJoinStatus(row, remainingSeats),
      };
    });
  }

  listPublic(input: Omit<EventPublicListInput, "from"> & { from?: Date }) {
    return this.repository.listPublic({
      ...input,
      from: input.from ?? new Date(Date.now() - 6 * 60 * 60_000),
      limit: Math.min(Math.max(input.limit, 1), 100),
    });
  }

  listOpenPlay(input: Omit<EventOpenPlayListInput, "from"> & { from?: Date }) {
    return this.repository.listOpenPlay({
      ...input,
      from: input.from ?? new Date(),
      limit: Math.min(Math.max(input.limit, 1), 100),
    });
  }

  openPlayCalendar(availableOnly: boolean) {
    return this.repository.openPlayCalendar(availableOnly);
  }

  async getPublic(eventId: string) {
    const event = await this.repository.getPublic(eventId);
    if (!event) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    return event;
  }

  async getPublicEvent(eventId: string) {
    const event = await this.getPublic(eventId);
    if (event.type === "PLAY") throw new EventError("EVENT_NOT_FOUND", "Event not found");
    return event;
  }

  /** `null` is a signed-out visitor, who may open exactly the public (`OPEN`) games. */
  async getVisiblePlay(eventId: string, viewerUserId: string | null) {
    const access = await this.repository.access(eventId);
    if (!access || access.type !== "PLAY") {
      throw new EventError("EVENT_NOT_FOUND", "Event not found");
    }
    return this.readPlayForViewer(eventId, access.status, viewerUserId);
  }

  /** A cancelled game stays readable to its own organisers and players (read-only); other states follow Play access. */
  private async readPlayForViewer(eventId: string, status: string, viewerUserId: string | null) {
    if (status === "CANCELLED") {
      if (!viewerUserId || !(await this.repository.canViewCancelledPlay(eventId, viewerUserId)))
        throw new EventError("EVENT_NOT_FOUND", "Event not found");
      const event = await this.repository.getPublic(eventId, true, true);
      if (!event) throw new EventError("EVENT_NOT_FOUND", "Event not found");
      return event;
    }
    if (!(await this.repository.canAccessPlay(eventId, viewerUserId)))
      throw new EventError("EVENT_NOT_FOUND", "Event not found");
    const event = await this.repository.getPublic(eventId, false, true);
    if (!event) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    return this.withVenuePin(event);
  }

  /** The exact pin is added only to a game the viewer may open, never to the open lists. */
  private async withVenuePin(event: PublicEvent): Promise<PublicEvent & VenuePinned> {
    const venuePin = event.placeId ? null : await this.repository.manualVenuePin(event.id);
    return { ...event, venuePin };
  }

  async getVisible(eventId: string, viewerUserId: string | null) {
    const access = await this.repository.access(eventId);
    if (!access) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    if (access.type === "PLAY") return this.readPlayForViewer(eventId, access.status, viewerUserId);
    return this.getPublic(eventId);
  }

  async getDirectionsVenue(
    userId: string | null,
    eventId: string,
  ): Promise<EventDirectionsVenue | null> {
    const event = await this.getVisible(eventId, userId);
    if (event.status !== "PUBLISHED") return null;
    if (!event.placeId) {
      const pin = (event as Partial<VenuePinned>).venuePin ?? null;
      if (!pin) return null;
      return {
        coordinates: { latitude: pin.latitude, longitude: pin.longitude },
        label: event.venueName || event.address || "",
        address: event.address ?? "",
        routingAvailable: this.drivingRoutes !== undefined,
      };
    }
    const place = await this.places.getPublic(event.placeId);
    if (!isGeographicCoordinates(place)) return null;
    return {
      coordinates: { latitude: place.latitude, longitude: place.longitude },
      label: place.name,
      address: place.address,
      routingAvailable: this.drivingRoutes !== undefined,
    };
  }

  getDrivingDirections(
    userId: string,
    eventId: string,
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ): Promise<DrivingDirectionsResult> {
    return calculateVenueDirections(
      this.drivingRoutes,
      () => this.getDirectionsVenue(userId, eventId),
      origin,
      signal,
    );
  }

  async getManaged(userId: string, eventId: string) {
    const access = await this.requireManage(userId, eventId);
    const event = await this.getPublic(eventId);
    if (access.type !== "PLAY") return event;
    const pinned = await this.withVenuePin(event);
    if (access.status !== "COMPLETED") return pinned;
    const officialResult = await this.repository.getPlayOfficialResult?.(eventId);
    return officialResult ? { ...pinned, officialResult } : pinned;
  }

  async requireCulturalManage(userId: string, eventId: string): Promise<void> {
    const access = await this.requireManage(userId, eventId);
    if (
      access.type !== "WATCH" ||
      access.watchKind !== "CULTURAL" ||
      access.status !== "PUBLISHED" ||
      !access.placeId
    ) {
      throw new EventError("EVENT_NOT_FOUND", "Active Cultural event not found");
    }
    if (!(await this.places.isVerifiedOwner(access.placeId, userId))) {
      throw new EventError(
        "WATCH_CULTURAL_OWNER_REQUIRED",
        "Only a verified owner of this Place can manage Cultural events",
      );
    }
  }

  async requirePublicCultural(eventId: string): Promise<void> {
    const event = await this.getPublicEvent(eventId);
    if (event.watchDetails?.kind !== "CULTURAL") {
      throw new EventError("EVENT_NOT_FOUND", "Cultural event not found");
    }
  }

  async requireMatchManage(userId: string, eventId: string): Promise<void> {
    const access = await this.requireManage(userId, eventId);
    if (access.type !== "WATCH" || access.watchKind !== "MATCH" || access.status !== "PUBLISHED") {
      throw new EventError("EVENT_NOT_FOUND", "Active Match event not found");
    }
  }

  async requirePublicMatch(eventId: string): Promise<void> {
    const event = await this.getPublicEvent(eventId);
    if (event.watchDetails?.kind !== "MATCH")
      throw new EventError("EVENT_NOT_FOUND", "Match event not found");
  }

  async attendanceSummaries(userIds: string[]) {
    const tallies = await this.repository.attendanceTallies(userIds);
    return new Map(userIds.map((id) => [id, attendanceSummary(tallies.get(id))]));
  }

  listManagedPlayEvents(userId: string, pastBefore?: Date) {
    return this.repository.listManagedPlayEvents(userId, pastBefore);
  }

  async getMyRsvp(userId: string, eventId: string) {
    const access = await this.repository.access(eventId);
    if (!access) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    if (access.type === "PLAY") {
      // A cancelled game is readable history for its own people; every action below stays off.
      const allowed =
        access.status === "CANCELLED"
          ? await this.repository.canViewCancelledPlay(eventId, userId)
          : await this.repository.canAccessPlay(eventId, userId);
      if (!allowed) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    }
    const rsvp = await this.repository.getRsvp(eventId, userId);
    const isCreator = access.createdByUserId === userId;
    const active = access.status === "PUBLISHED";
    const checkInOpensAt = eventCheckInOpensAt(access.startsAt);
    const now = new Date();
    const attended = rsvp?.status === "ATTENDED";
    const canJoin =
      active &&
      (access.type !== "PLAY" || now < access.startsAt) &&
      !isCreator &&
      (!rsvp || rsvp.status === "CANCELLED");
    const canCancelRsvp =
      active && !isCreator && Boolean(rsvp && ["CONFIRMED", "WAITLISTED"].includes(rsvp.status));
    // On a Play game the organiser records attendance; a player never self-marks it.
    const canCheckIn =
      active &&
      access.type !== "PLAY" &&
      !isCreator &&
      rsvp?.status === "CONFIRMED" &&
      now >= checkInOpensAt;

    let checkInUnavailableReason: string | null = null;
    if (!canCheckIn) {
      if (access.type === "PLAY") checkInUnavailableReason = "ORGANIZER_RECORDS";
      else if (isCreator) checkInUnavailableReason = "CREATOR";
      else if (!active) checkInUnavailableReason = "EVENT_INACTIVE";
      else if (attended) checkInUnavailableReason = "ALREADY_ATTENDED";
      else if (!rsvp) checkInUnavailableReason = "NO_RSVP";
      else if (rsvp.status === "WAITLISTED") checkInUnavailableReason = "WAITLISTED";
      else if (rsvp.status === "CANCELLED") checkInUnavailableReason = "CANCELLED";
      else if (rsvp.status === "CONFIRMED" && now < checkInOpensAt)
        checkInUnavailableReason = "TOO_EARLY";
      else checkInUnavailableReason = "RSVP_NOT_ELIGIBLE";
    }

    const reconfirmOpensAt = eventReconfirmOpensAt(access.startsAt);
    const canReconfirm =
      active &&
      !isCreator &&
      access.playReconfirmation &&
      rsvp?.status === "CONFIRMED" &&
      !rsvp.reconfirmedAt &&
      now >= reconfirmOpensAt &&
      now < access.startsAt;

    return {
      rsvp,
      actions: {
        isCreator,
        // The same authority as `getManaged`, so the page needs no separate /manage probe.
        canManage: await this.canManage(userId, access),
        reconfirmation: {
          enabled: access.playReconfirmation,
          opensAt: reconfirmOpensAt.toISOString(),
          reconfirmedAt: rsvp?.reconfirmedAt?.toISOString() ?? null,
          canReconfirm,
        },
        canJoin,
        canCancelRsvp,
        canCheckIn,
        checkInOpensAt: checkInOpensAt.toISOString(),
        attended,
        checkInUnavailableReason,
      },
    };
  }

  /** Optional reconfirmation: a confirmed player says they are still coming. No consequence if unused. */
  async reconfirm(userId: string, eventId: string): Promise<{ reconfirmedAt: string }> {
    const { rsvp, actions } = await this.getMyRsvp(userId, eventId);
    if (!actions.reconfirmation.canReconfirm) {
      if (rsvp?.reconfirmedAt) return { reconfirmedAt: rsvp.reconfirmedAt.toISOString() };
      throw new EventError(
        "EVENT_RECONFIRMATION_UNAVAILABLE",
        "Reconfirmation is not available for this game right now",
      );
    }
    const outcome = await this.repository.reconfirm(eventId, userId);
    if (outcome === "NOT_CONFIRMED")
      throw new EventError(
        "EVENT_RECONFIRMATION_UNAVAILABLE",
        "Only a confirmed player can reconfirm",
      );
    const refreshed = await this.repository.getRsvp(eventId, userId);
    return { reconfirmedAt: (refreshed?.reconfirmedAt ?? new Date()).toISOString() };
  }

  async requireMemberContent(userId: string, eventId: string): Promise<void> {
    if (!(await this.repository.canViewMemberContent(eventId, userId))) {
      throw new EventError(
        "EVENT_MEMBER_CONTENT_FORBIDDEN",
        "Event participation or management access required",
      );
    }
  }

  async formationRoster(userId: string, eventId: string) {
    await this.requireMemberContent(userId, eventId);
    return { players: await this.repository.formationRoster(eventId) };
  }

  async create(userId: string, input: EventCreateInput) {
    if (input.type === "PLAY") {
      this.requireFutureStart(input.startsAt);
      this.requireVenue(input.placeId, input.address);
      await this.requirePlayCommunity(userId, input.communityId);
      if (input.placeId) {
        if (!this.pitch) {
          throw new EventError("PLACE_REQUIRED", "Pitch validation is unavailable for this game");
        }
        await this.pitch.getApproved(input.placeId);
      }
      if (input.pitchBookingId) await this.requirePlayableBooking(userId, input);
    } else {
      if (input.pitchBookingId) {
        throw new EventError(
          "PITCH_BOOKING_MISMATCH",
          "Only a Play game can be opened from a pitch reservation",
        );
      }
      if (!input.placeId) throw new EventError("PLACE_REQUIRED", "Approved Place is required");
      await this.places.getPublic(input.placeId);
      if (
        input.watch?.kind === "CULTURAL" &&
        !(await this.places.isVerifiedOwner(input.placeId, userId))
      ) {
        throw new EventError(
          "WATCH_CULTURAL_OWNER_REQUIRED",
          "Only a verified owner of this Place can publish Cultural events",
        );
      }
    }
    if (input.entryFeeMinor > 0) {
      throw new EventError(
        "EVENT_PAYMENTS_NOT_ENABLED",
        "Paid RSVP will be enabled by the Payments slice",
      );
    }
    // The organiser's own pin wins; otherwise the address is looked up, outside any transaction.
    const location =
      input.type === "PLAY" && !input.play?.venuePin
        ? await this.locate?.({
            address: input.address ?? null,
            placeId: input.placeId ?? null,
            communityId: input.communityId ?? null,
          })
        : null;
    try {
      if (input.repeatWeeks > 0) {
        const startsAt = new Date(input.startsAt);
        const endsAt = input.endsAt ? new Date(input.endsAt) : null;
        return await this.repository.createWeekly(
          userId,
          input,
          weeklyOccurrences(startsAt, endsAt, input.timezone, input.repeatWeeks),
          location,
        );
      }
      return await this.repository.create(userId, input, location);
    } catch (error) {
      if (input.pitchBookingId && hasErrorCode(error, "P2002")) {
        throw new EventError(
          "PITCH_BOOKING_ALREADY_OPEN",
          "This reservation already has a game open for players",
        );
      }
      throw error;
    }
  }

  async requirePlayRefereeSearchAccess(
    userId: string,
    scope: {
      readonly communityId?: string | undefined;
      readonly pitchBookingId?: string | undefined;
    },
  ): Promise<void> {
    if (!scope.communityId && !scope.pitchBookingId) {
      throw new EventError("COMMUNITY_REQUIRED", "Community is required");
    }
    await this.requirePlayCommunity(userId, scope.communityId);
    if (scope.pitchBookingId) await this.getPlayableBooking(userId, scope.pitchBookingId);
  }

  /** Every Play game says where it is: a HOOMA Pitch or an address. */
  private requireVenue(placeId: string | null | undefined, address: string | null | undefined) {
    if (!placeId && !address?.trim())
      throw new EventError("PLACE_REQUIRED", "Choose a HOOMA Pitch or add an address");
  }

  private async pinIfMissing(eventId: string) {
    if (!this.locate) return;
    const game = await this.repository.unpinnedMatch(eventId);
    const location = game && (await this.locate(game));
    if (location) await this.repository.setMatchLocation(eventId, location);
  }

  /** A Play game cannot be published or moved to a kickoff that has already passed. */
  private requireFutureStart(startsAt: string): void {
    if (new Date(startsAt).getTime() <= Date.now())
      throw new EventError("EVENT_START_IN_PAST", "The kickoff must be in the future");
  }

  private async requirePlayCommunity(userId: string, communityId: string | null | undefined) {
    if (communityId) await this.communities.requireCoach(communityId, userId);
  }

  private async getPlayableBooking(userId: string, bookingId: string) {
    const booking = await this.pitchBookings?.getPlayableBooking(bookingId, userId);
    if (!booking) {
      throw new EventError(
        "PITCH_BOOKING_NOT_PLAYABLE",
        "Only your own confirmed, upcoming reservation can be opened for players",
      );
    }
    return booking;
  }

  private async requirePlayableBooking(userId: string, input: EventCreateInput): Promise<void> {
    const booking = await this.getPlayableBooking(userId, input.pitchBookingId as string);
    const endsAt = input.endsAt ? new Date(input.endsAt).getTime() : null;
    if (
      input.placeId !== booking.placeId ||
      new Date(input.startsAt).getTime() !== booking.startsAt.getTime() ||
      (endsAt !== null && endsAt !== booking.endsAt.getTime())
    ) {
      throw new EventError(
        "PITCH_BOOKING_MISMATCH",
        "The game must use the reserved pitch and time",
      );
    }
  }

  async update(userId: string, eventId: string, input: EventUpdateInput) {
    const access = await this.requireManage(userId, eventId);
    if (access.status !== "PUBLISHED")
      throw new EventError("EVENT_NOT_EDITABLE", "Only published events can be edited");
    if (access.type === "PLAY" && input.watch) {
      throw new EventError("EVENT_NOT_EDITABLE", "Watch settings are not valid for a Play event");
    }
    if (access.type === "WATCH" && input.play) {
      throw new EventError("EVENT_NOT_EDITABLE", "Play settings are not valid for a Watch event");
    }
    if (
      access.type === "PLAY" &&
      input.startsAt !== undefined &&
      new Date(input.startsAt).getTime() !== access.startsAt.getTime()
    ) {
      this.requireFutureStart(input.startsAt);
    }
    if (
      access.type === "WATCH" &&
      access.placeId &&
      access.watchKind === "CULTURAL" &&
      !(await this.places.isVerifiedOwner(access.placeId, userId))
    ) {
      throw new EventError(
        "WATCH_CULTURAL_OWNER_REQUIRED",
        "Only a verified owner of this Place can manage Cultural events",
      );
    }
    if (access.type === "PLAY" && input.address !== undefined)
      this.requireVenue(access.placeId, input.address);
    try {
      const updated = await this.repository.update(eventId, input);
      if (access.type === "PLAY") await this.pinIfMissing(eventId);
      return updated;
    } catch (error) {
      if (error instanceof Error && error.message === "EVENT_NOT_EDITABLE")
        throw new EventError("EVENT_NOT_EDITABLE", "Only published events can be edited");
      if (error instanceof Error && error.message === "EVENT_TIME_INVALID")
        throw new EventError("EVENT_TIME_INVALID", "Event end time must be after start time");
      if (error instanceof Error && error.message === "EVENT_VENUE_PIN_INVALID")
        throw new EventError(
          "EVENT_VENUE_PIN_INVALID",
          "A map pin needs an address and only applies to an Other location game",
        );
      if (error instanceof Error && error.message === "WATCH_EVENT_KIND_IMMUTABLE")
        throw new EventError(
          "WATCH_EVENT_KIND_IMMUTABLE",
          "A Watch event cannot change between Match and Cultural after publishing",
        );
      throw error;
    }
  }

  async cancel(userId: string, eventId: string) {
    const access = await this.requireManage(userId, eventId);
    if (access.status !== "PUBLISHED")
      throw new EventError("EVENT_NOT_CANCELLABLE", "Event is not active");
    try {
      return await this.repository.cancel(eventId);
    } catch (error) {
      if (error instanceof Error && error.message === "EVENT_NOT_CANCELLABLE")
        throw new EventError("EVENT_NOT_CANCELLABLE", "Event is not active");
      throw error;
    }
  }

  async complete(userId: string, eventId: string) {
    const access = await this.requireManage(userId, eventId);
    if (access.status !== "PUBLISHED")
      throw new EventError("EVENT_NOT_COMPLETABLE", "Event is not active");
    try {
      return await this.repository.complete(eventId);
    } catch (error) {
      if (error instanceof Error && error.message === "EVENT_NOT_COMPLETABLE")
        throw new EventError("EVENT_NOT_COMPLETABLE", "Event is not active");
      throw error;
    }
  }

  async join(userId: string, eventId: string) {
    const access = await this.repository.access(eventId);
    if (!access || access.status !== "PUBLISHED")
      throw new EventError("EVENT_NOT_FOUND", "Active event not found");
    if (access.type === "PLAY" && !(await this.repository.canAccessPlay(eventId, userId))) {
      throw new EventError("EVENT_NOT_FOUND", "Active event not found");
    }
    if (access.createdByUserId === userId) {
      throw new EventError(
        "EVENT_CREATOR_PARTICIPATION_FORBIDDEN",
        "Event creator does not join through participant RSVP",
      );
    }
    if (access.entryFeeMinor > 0n)
      throw new EventError(
        "EVENT_PAYMENTS_NOT_ENABLED",
        "Paid RSVP will be enabled by the Payments slice",
      );
    try {
      return await this.repository.join(eventId, userId);
    } catch (error) {
      if (error instanceof Error && error.message === "EVENT_FULL")
        throw new EventError("EVENT_FULL", "Event is full and waitlist is disabled");
      if (error instanceof Error && error.message === "EVENT_NOT_ACTIVE")
        throw new EventError("EVENT_NOT_ACTIVE", "Event is no longer open for RSVP");
      if (error instanceof Error && error.message === "EVENT_CREATOR_PARTICIPATION_FORBIDDEN")
        throw new EventError(
          "EVENT_CREATOR_PARTICIPATION_FORBIDDEN",
          "Event creator does not join through participant RSVP",
        );
      throw error;
    }
  }

  async cancelRsvp(userId: string, eventId: string) {
    const access = await this.repository.access(eventId);
    if (!access) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    if (access.type === "PLAY" && !(await this.repository.canAccessPlay(eventId, userId))) {
      throw new EventError("EVENT_NOT_FOUND", "Event not found");
    }
    if (access.createdByUserId === userId) {
      throw new EventError(
        "EVENT_CREATOR_PARTICIPATION_FORBIDDEN",
        "Event creator does not cancel participant RSVP",
      );
    }
    try {
      return await this.repository.cancelRsvp(eventId, userId);
    } catch (error) {
      if (error instanceof Error && error.message === "RSVP_ALREADY_ATTENDED")
        throw new EventError("RSVP_ALREADY_ATTENDED", "An attended RSVP cannot be cancelled");
      throw error;
    }
  }

  async invitePlayer(userId: string, eventId: string, targetUserId: string) {
    const access = await this.requireManage(userId, eventId);
    if (access.type !== "PLAY" || access.status !== "PUBLISHED") {
      throw new EventError(
        "EVENT_INVITE_NOT_AVAILABLE",
        "Only an active Play event can invite players",
      );
    }
    if (targetUserId === userId) {
      throw new EventError("EVENT_INVITE_SELF", "You cannot invite yourself to your own event");
    }
    const existingRsvp = await this.repository.getRsvp(eventId, targetUserId);
    if (existingRsvp && ["CONFIRMED", "WAITLISTED", "ATTENDED"].includes(existingRsvp.status)) {
      throw new EventError("EVENT_INVITE_ALREADY_JOINED", "This player is already in the event");
    }
    try {
      return await this.repository.upsertPlayerInvite(eventId, targetUserId, userId);
    } catch (error) {
      if (error instanceof Error && error.message === "EVENT_INVITE_NOT_AVAILABLE")
        throw new EventError(
          "EVENT_INVITE_NOT_AVAILABLE",
          "Only an active Play event can invite players",
        );
      if (error instanceof Error && error.message === "EVENT_INVITE_ALREADY_JOINED")
        throw new EventError("EVENT_INVITE_ALREADY_JOINED", "This player is already in the event");
      throw error;
    }
  }

  /** The organiser's earlier players who can still be invited to this game (never auto-enrolled). */
  async previousPlayersForInvite(userId: string, eventId: string) {
    const access = await this.requireInvitableGame(userId, eventId);
    return {
      players: await this.repository.previousPlayersForInvite({
        eventId,
        organiserUserId: userId,
        communityId: access.communityId,
        limit: 40,
      }),
    };
  }

  /** Sends the canonical Event invitation to a player from the organiser's earlier games. */
  async invitePreviousPlayer(userId: string, eventId: string, targetUserId: string) {
    const access = await this.requireInvitableGame(userId, eventId);
    const [eligible] = await this.repository.previousPlayersForInvite({
      eventId,
      organiserUserId: userId,
      communityId: access.communityId,
      targetUserId,
      limit: 1,
    });
    if (!eligible) {
      throw new EventError(
        "EVENT_INVITE_NOT_ELIGIBLE",
        "This player did not play your earlier games or is already in or invited to this one",
      );
    }
    return this.invitePlayer(userId, eventId, targetUserId);
  }

  private async requireInvitableGame(userId: string, eventId: string) {
    const access = await this.requireManage(userId, eventId);
    if (access.type !== "PLAY" || access.status !== "PUBLISHED") {
      throw new EventError(
        "EVENT_INVITE_NOT_AVAILABLE",
        "Only an active Play event can invite players",
      );
    }
    return access;
  }

  incomingPlayerInvites(userId: string) {
    return this.repository.listIncomingPlayerInvites(userId);
  }

  pendingPlayerInvitesForManager(userId: string) {
    return this.repository.listPendingPlayerInvitesForManager(userId);
  }

  async acceptPlayerInvite(userId: string, inviteId: string) {
    const invite = await this.repository.getPlayerInviteForTarget(inviteId, userId);
    if (!invite) throw new EventError("EVENT_INVITE_NOT_FOUND", "Event invitation not found");
    if (invite.status !== "PENDING") {
      throw new EventError("EVENT_INVITE_CLOSED", "This event invitation is already closed");
    }
    try {
      const accepted = await this.repository.acceptPlayerInvite(inviteId, userId);
      if (!accepted) {
        throw new EventError("EVENT_INVITE_CLOSED", "This event invitation is already closed");
      }
      return accepted;
    } catch (error) {
      if (error instanceof EventError) throw error;
      if (error instanceof Error && error.message === "EVENT_FULL") {
        throw new EventError("EVENT_FULL", "Event is full and waitlist is disabled");
      }
      if (error instanceof Error && error.message === "EVENT_NOT_ACTIVE") {
        throw new EventError("EVENT_INVITE_CLOSED", "This event invitation is no longer active");
      }
      if (error instanceof Error && error.message === "EVENT_CREATOR_PARTICIPATION_FORBIDDEN") {
        throw new EventError(
          "EVENT_CREATOR_PARTICIPATION_FORBIDDEN",
          "Event creator does not join through participant RSVP",
        );
      }
      if (error instanceof Error && error.message === "EVENT_INVITE_STATE_CHANGED") {
        throw new EventError("EVENT_INVITE_CLOSED", "This event invitation is already closed");
      }
      throw error;
    }
  }

  async declinePlayerInvite(userId: string, inviteId: string) {
    const invite = await this.repository.getPlayerInviteForTarget(inviteId, userId);
    if (!invite) throw new EventError("EVENT_INVITE_NOT_FOUND", "Event invitation not found");
    if (invite.status !== "PENDING") {
      throw new EventError("EVENT_INVITE_CLOSED", "This event invitation is already closed");
    }
    const declined = await this.repository.declinePlayerInvite(inviteId, userId);
    if (!declined) {
      throw new EventError("EVENT_INVITE_CLOSED", "This event invitation is already closed");
    }
    return { invite: declined };
  }

  async createFormation(userId: string, eventId: string, input: EventFormationInput) {
    const access = await this.repository.access(eventId);
    if (!access) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    // Anyone else may save only as the appointed lineup manager, decided under the event lock.
    const asLineupManager = !(await this.canManage(userId, access));
    if (asLineupManager && (await this.repository.lineupManager(eventId)) !== userId)
      throw new EventError("EVENT_MANAGE_FORBIDDEN", "You cannot edit this lineup");
    if (access.type !== "PLAY" || !access.playFormat) {
      throw new EventError(
        "EVENT_FORMATION_INVALID_CONTEXT",
        "Formations are available only for Play events",
      );
    }
    if (input.format !== access.playFormat) {
      throw new EventError(
        "EVENT_FORMATION_FORMAT_MISMATCH",
        "Formation format must match the Event format",
      );
    }
    const expectedTeamSize = FOOTBALL_FORMAT_PLAYER_COUNTS[access.playFormat];
    const teamACount = input.slots.filter((slot) => slot.team === "A").length;
    const teamBCount = input.slots.filter((slot) => slot.team === "B").length;
    if (teamACount !== expectedTeamSize || teamBCount !== expectedTeamSize) {
      throw new EventError(
        "EVENT_FORMATION_INVALID_SLOT_COUNT",
        `Formation must contain exactly ${expectedTeamSize} slots per team`,
      );
    }
    const used = new Set<string>();
    for (const slot of input.slots) {
      if (!slot.userId) continue;
      if (used.has(slot.userId)) {
        throw new EventError(
          "EVENT_FORMATION_DUPLICATE_PLAYER",
          "A player can appear only once in an event formation",
        );
      }
      used.add(slot.userId);
    }
    const outcome = await this.repository.createFormation(userId, eventId, input, asLineupManager);
    if ("record" in outcome) return outcome.record;
    if (outcome.refused === "FORBIDDEN")
      throw new EventError("EVENT_MANAGE_FORBIDDEN", "You cannot edit this lineup");
    if (outcome.refused === "STALE")
      throw new EventError("EVENT_FORMATION_STALE", "A newer lineup was saved");
    throw new EventError(
      "EVENT_FORMATION_INVALID_PLAYER",
      "Formation players must have a confirmed or attended RSVP for this event",
    );
  }

  /** Only the organizer chooses the lineup manager, from the players already in the match. */
  async appointLineupManager(userId: string, eventId: string, managerUserId: string) {
    await this.requireLineupOwner(userId, eventId);
    if (!(await this.repository.appointLineupManager(eventId, managerUserId)))
      throw new EventError(
        "EVENT_LINEUP_MANAGER_INELIGIBLE",
        "Choose a joined player of this match",
      );
    return { userId: managerUserId };
  }

  async removeLineupManager(userId: string, eventId: string) {
    await this.requireLineupOwner(userId, eventId);
    await this.repository.removeLineupManager(eventId);
    return { userId: null };
  }

  private async requireLineupOwner(userId: string, eventId: string): Promise<void> {
    const access = await this.repository.access(eventId);
    if (!access) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    if (access.type !== "PLAY" || access.createdByUserId !== userId)
      throw new EventError("EVENT_MANAGE_FORBIDDEN", "Only the organizer appoints the manager");
  }

  async listFormations(userId: string, eventId: string) {
    const access = await this.repository.access(eventId);
    if (!access) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    await this.requireMemberContent(userId, eventId);
    return this.repository.listFormations(eventId, await this.canManage(userId, access));
  }

  /**
   * The lineup anyone allowed to open the Play game may see: the latest published formation
   * (its editors also see the newest draft), the confirmed roster, and the teams the viewer
   * may edit. The organizer and the appointed lineup manager edit both.
   */
  async lineup(userId: string | null, eventId: string) {
    await this.getVisiblePlay(eventId, userId);
    const access = await this.repository.access(eventId);
    if (!access) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    const isOrganizer = access.createdByUserId === userId;
    const [players, managerUserId] = await Promise.all([
      this.repository.formationRoster(eventId),
      this.repository.lineupManager(eventId),
    ]);
    const isManager =
      !isOrganizer &&
      access.status === "PUBLISHED" &&
      managerUserId === userId &&
      players.some((player) => player.userId === userId);
    const canEdit = isOrganizer || isManager;
    const formation = await this.repository.latestFormation(eventId, canEdit);
    return {
      // Record id, name, publish state, format and slots all come from this one record.
      recordId: formation?.id ?? null,
      name: formation?.name ?? null,
      published: formation?.published ?? null,
      format: formation?.format ?? null,
      slots: formation?.slots ?? [],
      players,
      editableTeams: canEdit ? (["A", "B"] as const) : ([] as const),
      lineupManager: isOrganizer
        ? {
            userId: managerUserId,
            candidateIds: players
              .map((player) => player.userId)
              .filter((id) => id !== access.createdByUserId),
          }
        : null,
    };
  }

  async checkIn(
    userId: string,
    eventId: string,
    latitude?: number | null,
    longitude?: number | null,
  ) {
    try {
      return await this.repository.checkIn(eventId, userId, latitude, longitude);
    } catch (error) {
      if (error instanceof Error && error.message === "EVENT_CREATOR_PARTICIPATION_FORBIDDEN") {
        throw new EventError(
          "EVENT_CREATOR_PARTICIPATION_FORBIDDEN",
          "Event creator does not use participant check-in",
        );
      }
      if (error instanceof Error && error.message === "EVENT_CHECK_IN_ORGANIZER_ONLY") {
        throw new EventError(
          "EVENT_CHECK_IN_ORGANIZER_ONLY",
          "The organizer records attendance for a Play game",
        );
      }
      if (error instanceof Error && error.message === "EVENT_NOT_ACTIVE") {
        throw new EventError("EVENT_NOT_ACTIVE", "Event is not active for check-in");
      }
      if (error instanceof Error && error.message === "EVENT_CHECK_IN_NOT_OPEN") {
        throw new EventError(
          "EVENT_CHECK_IN_NOT_OPEN",
          "Check-in opens 60 minutes before the Event starts",
        );
      }
      if (error instanceof Error && error.message === "EVENT_CHECK_IN_REQUIRES_CONFIRMED_RSVP") {
        throw new EventError(
          "EVENT_CHECK_IN_REQUIRES_CONFIRMED_RSVP",
          "Confirmed RSVP required for check-in",
        );
      }
      throw error;
    }
  }

  async chat(userId: string, eventId: string) {
    const messages = await this.repository.listChat(eventId, userId);
    if (!messages)
      throw new EventError("EVENT_CHAT_FORBIDDEN", "Active RSVP and open chat window required");
    return messages;
  }

  async postChat(userId: string, eventId: string, body: string) {
    const message = await this.repository.postChat(eventId, userId, body);
    if (!message)
      throw new EventError("EVENT_CHAT_FORBIDDEN", "Active RSVP and open chat window required");
    return message;
  }

  /** Organiser view of who came: the roster with attendance state and the no-show reporting window. */
  async attendance(userId: string, eventId: string) {
    const access = await this.requireNoShowManage(userId, eventId);
    const window = eventNoShowWindow(access.startsAt, access.endsAt);
    const now = new Date();
    const attendedWindow = eventAttendanceWindow(access.startsAt, access.endsAt);
    return {
      window: {
        opensAt: window.opensAt.toISOString(),
        closesAt: window.closesAt.toISOString(),
        open: now >= window.opensAt && now <= window.closesAt,
      },
      attendedWindow: {
        opensAt: attendedWindow.opensAt.toISOString(),
        closesAt: attendedWindow.closesAt.toISOString(),
        open: now >= attendedWindow.opensAt && now <= attendedWindow.closesAt,
      },
      players: (await this.repository.attendanceRoster(eventId)).map((player) => ({
        ...player,
        isOrganizer: player.userId === access.createdByUserId,
      })),
    };
  }

  /** A confirmed player who never checked in is recorded as a no-show; attended players are protected. */
  async markNoShow(userId: string, eventId: string, targetUserId: string): Promise<void> {
    const access = await this.requireOrganizerAttendance(userId, eventId);
    this.requireNotOrganizer(access, targetUserId);
    this.requireNoShowWindowOpen(access);
    const outcome = await this.repository.markNoShow(eventId, targetUserId);
    if (outcome === "ATTENDED")
      throw new EventError("RSVP_ALREADY_ATTENDED", "An attended player cannot be a no-show");
    if (outcome === "NOT_ELIGIBLE")
      throw new EventError(
        "EVENT_NO_SHOW_NOT_ELIGIBLE",
        "Only a confirmed player can be recorded as a no-show",
      );
  }

  /** Corrects a mistaken no-show within the same reporting window. */
  async clearNoShow(userId: string, eventId: string, targetUserId: string): Promise<void> {
    const access = await this.requireOrganizerAttendance(userId, eventId);
    this.requireNoShowWindowOpen(access);
    const outcome = await this.repository.clearNoShow(eventId, targetUserId);
    if (outcome === "NOT_MARKED")
      throw new EventError("EVENT_NO_SHOW_NOT_ELIGIBLE", "This player is not marked as a no-show");
  }

  /** The organiser's own seat is never recorded as attended or no-show by this mechanism. */
  private requireNotOrganizer(access: { createdByUserId: string }, targetUserId: string) {
    if (access.createdByUserId === targetUserId)
      throw new EventError(
        "EVENT_ATTENDANCE_NOT_ELIGIBLE",
        "The organizer's own seat is not recorded as attendance",
      );
  }

  /** The organiser records that a confirmed player came; only the organiser can, and only inside the window. */
  async markAttended(userId: string, eventId: string, targetUserId: string): Promise<void> {
    const access = await this.requireOrganizerAttendance(userId, eventId);
    this.requireNotOrganizer(access, targetUserId);
    this.requireAttendanceWindowOpen(access);
    const outcome = await this.repository.markAttended(eventId, targetUserId);
    if (outcome === "NOT_ELIGIBLE")
      throw new EventError(
        "EVENT_ATTENDANCE_NOT_ELIGIBLE",
        "Only a confirmed player can be marked as attended",
      );
  }

  /** Corrects an organiser mark in the same window; a genuine check-in is never rewritten. */
  async clearAttended(userId: string, eventId: string, targetUserId: string): Promise<void> {
    const access = await this.requireOrganizerAttendance(userId, eventId);
    this.requireAttendanceWindowOpen(access);
    const outcome = await this.repository.clearAttended(eventId, targetUserId);
    if (outcome === "NOT_MARKED")
      throw new EventError(
        "EVENT_ATTENDANCE_NOT_ELIGIBLE",
        "This player is not marked as attended",
      );
    if (outcome === "CHECKED_IN")
      throw new EventError("EVENT_ATTENDANCE_CHECKED_IN", "A recorded check-in cannot be changed");
  }

  /** Only the organizer who created the Play game records attendance, not coaches or founders. */
  private async requireOrganizerAttendance(userId: string, eventId: string) {
    const access = await this.requireNoShowManage(userId, eventId);
    if (access.createdByUserId !== userId)
      throw new EventError("EVENT_MANAGE_FORBIDDEN", "Only the organizer records attendance");
    return access;
  }

  private requireAttendanceWindowOpen(access: EventAccessRecord): void {
    const window = eventAttendanceWindow(access.startsAt, access.endsAt);
    const now = new Date();
    if (now < window.opensAt || now > window.closesAt)
      throw new EventError(
        "EVENT_ATTENDANCE_WINDOW_CLOSED",
        "Attendance can be recorded from one hour before kickoff until 24 hours after the game ends",
      );
  }

  playHomeShare(userId: string, eventId: string, shared?: boolean) {
    return this.repository.playHomeShare(userId, eventId, shared);
  }

  /** Shares a published, upcoming, public game to one community; the organiser must manage the game. */
  async placePlayCommunityShare(
    userId: string,
    eventId: string,
    group: PlayShareGroup,
  ): Promise<void> {
    const access = await this.requireManage(userId, eventId);
    if (access.type !== "PLAY") throw new EventError("EVENT_NOT_FOUND", "Event not found");
    await this.repository.placePlayCommunityShare(userId, eventId, group);
  }

  /** Play games of the last 90 days that the organiser hosted or played in: their players, not future games. */
  recentPlayParticipants(organizerId: string, now = new Date()) {
    const from = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    return this.repository.recentPlayParticipants(organizerId, { from, to: now });
  }

  /** Keyset pages of the creator's own games; a malformed cursor is refused, never guessed. */
  listMinePlayEvents(userId: string, cursor?: string | null, limit = 50) {
    let decoded: { startsAt: Date; id: string } | null = null;
    if (cursor) {
      const [at, id] = cursor.split("|");
      const startsAt = at ? new Date(at) : null;
      if (!startsAt || Number.isNaN(startsAt.getTime()) || !id)
        throw new EventError("EVENT_NOT_FOUND", "Invalid page cursor");
      decoded = { startsAt, id };
    }
    return this.repository.listMinePlayEvents(userId, {
      cursor: decoded,
      limit: Math.min(Math.max(1, limit), 50),
    });
  }

  private async requireNoShowManage(userId: string, eventId: string) {
    const access = await this.requireManage(userId, eventId);
    if (access.type !== "PLAY" || access.status === "CANCELLED")
      throw new EventError("EVENT_NO_SHOW_NOT_ELIGIBLE", "Attendance applies to played Play games");
    return access;
  }

  private requireNoShowWindowOpen(access: EventAccessRecord): void {
    const window = eventNoShowWindow(access.startsAt, access.endsAt);
    const now = new Date();
    if (now < window.opensAt || now > window.closesAt)
      throw new EventError(
        "EVENT_NO_SHOW_WINDOW_CLOSED",
        "No-shows can be recorded from the end of the game until 24 hours later",
      );
  }

  /** The one manage rule (creator, or a Play game's community coach), offered to Event sharing. */
  canManageGame(userId: string, access: ManageFacts): Promise<boolean> {
    return this.canManage(userId, access);
  }

  private async canManage(userId: string, access: ManageFacts): Promise<boolean> {
    if (access.createdByUserId === userId) return true;
    if (access.type !== "PLAY" || !access.communityId) return false;
    try {
      await this.communities.requireCoach(access.communityId, userId);
      return true;
    } catch (error) {
      if (hasErrorCode(error, "COMMUNITY_COACH_REQUIRED")) return false;
      throw error;
    }
  }

  private async requireManage(userId: string, eventId: string) {
    const access = await this.repository.access(eventId);
    if (!access) throw new EventError("EVENT_NOT_FOUND", "Event not found");
    if (await this.canManage(userId, access)) return access;
    throw new EventError("EVENT_MANAGE_FORBIDDEN", "Only the Watch event creator can manage it");
  }
}
