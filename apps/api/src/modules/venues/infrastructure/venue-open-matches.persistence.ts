import type { Prisma } from "@hooma/database";
import {
  canOpenVenueMatch,
  openMatchRemaining,
  validOpenMatchSpots,
  venueAnswerSnapshot,
  venueBookingStatusAt,
  type VenueGuestAnswer,
  type VenueGuestQuestion,
  type VenueOpenMatchCard,
  type VenueOpenMatchGroupQuery,
  type VenueOpenMatchJoin,
  type VenueOpenMatchShare,
  type VenueOpenMatchUpdate,
} from "@hooma/contracts/venues";
import { VenueError } from "../domain/venue-error.js";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import type { VenueBookingNotificationWriter } from "../../notifications/boundary/venue-booking-notifications.js";
import {
  getVenueListing,
  publicVenueWhere,
  managedVenueWhere,
} from "./venue-listings.persistence.js";
import { lockVenueWriting } from "./venue-management.persistence.js";
import {
  bookingRequestsInclude,
  bookingSummary,
  type BookingFacts,
} from "./venue-bookings.persistence.js";

const matchInclude = {
  openMatch: { include: { _count: { select: { participants: { where: { leftAt: null } } } } } },
} satisfies Prisma.VenueBookingInclude;
type MatchBooking = Prisma.VenueBookingGetPayload<{ include: typeof matchInclude }>;
function card(booking: MatchBooking, now: Date): VenueOpenMatchCard {
  const details = booking.details as unknown as BookingFacts;
  const match = booking.openMatch!;
  const open = booking.status === "CONFIRMED" && match.open;
  return {
    bookingId: booking.id,
    listingId: booking.listingId,
    title: details.listingTitle,
    optionName: details.optionName,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    currency: details.currency,
    timezone: details.timezone,
    totalMinor: details.totalMinor,
    reservedQuantity: booking.quantity,
    remaining: openMatchRemaining(match.spotLimit, match._count.participants, open),
    status: venueBookingStatusAt(booking, now),
    open,
    participantQuestions: match.participantQuestions as unknown as VenueGuestQuestion[],
    safety: details.safety ?? null,
  };
}
function activeWhere(places: VenuePlacesReader, now: Date): Prisma.VenueBookingWhereInput {
  return {
    status: "CONFIRMED",
    startsAt: { gt: now },
    listing: publicVenueWhere(places),
    openMatch: { is: { open: true } },
  };
}
function openCards(rows: MatchBooking[], now: Date) {
  return rows.map((row) => card(row, now)).filter(({ remaining }) => remaining > 0);
}
export async function listVenueOpenMatches(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  listingId: string,
  now: Date,
) {
  await getVenueListing(tx, places, listingId);
  const rows = await tx.venueBooking.findMany({
    where: { ...activeWhere(places, now), listingId },
    include: matchInclude,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: 40,
  });
  return { matches: openCards(rows, now) };
}
export async function listJoinedVenueMatches(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
) {
  const rows = await tx.venueBooking.findMany({
    where: { openMatch: { is: { participants: { some: { userId, leftAt: null } } } } },
    include: matchInclude,
    orderBy: [{ startsAt: "desc" }, { id: "desc" }],
    take: 40,
  });
  return { matches: rows.map((row) => card(row, now)) };
}
/** An invited player's view: an open match anyone may join, or one they already joined. */
export async function getVenueOpenMatch(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  id: string,
  now: Date,
) {
  const joined = await tx.venueOpenMatchParticipant.count({
    where: { bookingId: id, userId, leftAt: null },
  });
  const row = await tx.venueBooking.findFirst({
    where: { id, ...(joined ? {} : activeWhere(places, now)) },
    include: matchInclude,
  });
  if (!row) throw new VenueError(404, "VENUE_OPEN_MATCH_CLOSED", "This match is not open");
  return { match: card(row, now), joined: joined > 0 };
}
async function lockedBooking(tx: Prisma.TransactionClient, places: VenuePlacesReader, id: string) {
  const reference = await tx.venueBooking.findUnique({
    where: { id },
    select: { listingId: true },
  });
  if (!reference) throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
  await lockVenueWriting(tx, places, reference.listingId);
  return tx.venueBooking.findUniqueOrThrow({ where: { id }, include: matchInclude });
}
function requireLive(row: MatchBooking, now: Date) {
  if (row.status !== "CONFIRMED" || row.startsAt <= now)
    throw new VenueError(
      409,
      "VENUE_OPEN_MATCH_CLOSED",
      "Only an upcoming confirmed booking can admit participants",
    );
}

export async function updateVenueOpenMatch(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  id: string,
  input: VenueOpenMatchUpdate,
  now: Date,
) {
  const row = await lockedBooking(tx, places, id);
  if (row.userId !== userId)
    throw new VenueError(403, "VENUE_FORBIDDEN", "Only the organizer can manage open spots");
  requireLive(row, now);
  if (row.revision !== input.revision)
    throw new VenueError(409, "VENUE_BOOKING_CHANGED", "Booking changed; reload");
  const details = row.details as unknown as BookingFacts;
  if (
    !validOpenMatchSpots(row.quantity, input.spots) ||
    input.spots < (row.openMatch?._count.participants ?? 0)
  )
    throw new VenueError(
      400,
      "VENUE_INVALID_OPEN_MATCH",
      "Open spots must fit the already paid reservation",
    );
  if (input.open) {
    const listing = await getVenueListing(tx, places, row.listingId);
    const option = listing.options.find(({ id }) => id === details.optionId);
    if (!details.openMatchEligible || !option || !canOpenVenueMatch(listing, option))
      throw new VenueError(
        400,
        "VENUE_INVALID_OPEN_MATCH",
        "This reservation cannot currently be opened",
      );
  }
  const questions = (details.participantQuestions ?? []).map(
    ({ id, label, options, min, max }) => ({
      id,
      label,
      ...(options ? { options: [...options] } : {}),
      ...(min === undefined ? {} : { min }),
      ...(max === undefined ? {} : { max }),
    }),
  );
  if (!row.openMatch && !input.open)
    throw new VenueError(409, "VENUE_OPEN_MATCH_CLOSED", "No open match to close");
  await tx.venueOpenMatch.upsert({
    where: { bookingId: id },
    create: {
      bookingId: id,
      spotLimit: input.spots,
      open: input.open,
      participantQuestions: questions,
    },
    update: { spotLimit: input.spots, open: input.open },
  });
  const updated = await tx.venueBooking.update({
    where: { id },
    data: { revision: { increment: 1 } },
    include: bookingRequestsInclude(now),
  });
  return { booking: bookingSummary(updated, now) };
}
export async function joinVenueOpenMatch(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  notify: VenueBookingNotificationWriter,
  userId: string,
  id: string,
  input: VenueOpenMatchJoin,
  now: Date,
) {
  const row = await lockedBooking(tx, places, id);
  requireLive(row, now);
  if (row.userId === userId)
    throw new VenueError(
      400,
      "VENUE_INVALID_OPEN_MATCH",
      "The organizer already belongs to this booking",
    );
  await getVenueListing(tx, places, row.listingId);
  const previous = await tx.venueOpenMatchParticipant.findUnique({
    where: { bookingId_userId: { bookingId: id, userId } },
  });
  if (previous && !previous.leftAt) return { match: card(row, now) };
  const match = row.openMatch;
  if (!match || !match.open || match._count.participants >= match.spotLimit)
    throw new VenueError(409, "VENUE_OPEN_MATCH_FULL", "No open spots remain");
  const answers = venueAnswerSnapshot(
    match.participantQuestions as unknown as VenueGuestQuestion[],
    input.answers ?? {},
  );
  if (!answers)
    throw new VenueError(
      400,
      "VENUE_INVALID_GUEST_DETAILS",
      "Complete the required participant questions",
    );
  const facts = answers.map(({ id, label, kind, value }) => ({ id, label, kind, value }));
  await tx.venueOpenMatchParticipant.upsert({
    where: { bookingId_userId: { bookingId: id, userId } },
    create: { bookingId: id, userId, answers: facts },
    update: { leftAt: null, joinedAt: now, answers: facts },
  });
  const updated = await tx.venueBooking.update({
    where: { id },
    data: { revision: { increment: 1 } },
    include: matchInclude,
  });
  await notify(tx, {
    recipientUserId: row.userId,
    actorUserId: userId,
    bookingId: id,
    revision: updated.revision,
    type: "VENUE_BOOKING_UPDATED",
  });
  return { match: card(updated, now) };
}
export async function leaveVenueOpenMatch(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  notify: VenueBookingNotificationWriter,
  userId: string,
  id: string,
  now: Date,
) {
  const row = await lockedBooking(tx, places, id);
  requireLive(row, now);
  const changed = await tx.venueOpenMatchParticipant.updateMany({
    where: { bookingId: id, userId, leftAt: null },
    data: { leftAt: now },
  });
  if (!changed.count) return { left: true };
  const updated = await tx.venueBooking.update({
    where: { id },
    data: { revision: { increment: 1 } },
  });
  await notify(tx, {
    recipientUserId: row.userId,
    actorUserId: userId,
    bookingId: id,
    revision: updated.revision,
    type: "VENUE_BOOKING_UPDATED",
  });
  return { left: true };
}
/** The organizer asks one member to the match. An invitation holds no spot and changes no payment. */
export async function inviteToVenueOpenMatch(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  notify: VenueBookingNotificationWriter,
  userId: string,
  id: string,
  invitedUserId: string,
  now: Date,
) {
  const row = await lockedBooking(tx, places, id);
  if (row.userId !== userId)
    throw new VenueError(403, "VENUE_FORBIDDEN", "Only the organizer can invite players");
  requireLive(row, now);
  await getVenueListing(tx, places, row.listingId);
  if (!row.openMatch?.open || row.openMatch._count.participants >= row.openMatch.spotLimit)
    throw new VenueError(409, "VENUE_OPEN_MATCH_CLOSED", "No open spots to share");
  const joined = await tx.venueOpenMatchParticipant.count({
    where: { bookingId: id, userId: invitedUserId, leftAt: null },
  });
  if (joined || invitedUserId === userId)
    throw new VenueError(409, "VENUE_ALREADY_JOINED", "This player is already in the match");
  const refused = await notify(tx, {
    recipientUserId: invitedUserId,
    actorUserId: userId,
    bookingId: id,
    revision: 0,
    type: "VENUE_OPEN_MATCH_INVITED",
  });
  if (refused === "DUPLICATE")
    throw new VenueError(409, "VENUE_ALREADY_INVITED", "This player is already invited");
  if (refused === "LIMIT")
    throw new VenueError(429, "VENUE_INVITE_LIMIT", "This match has sent all its invitations");
}
export async function shareVenueOpenMatch(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  id: string,
  input: VenueOpenMatchShare,
  now: Date,
) {
  const row = await lockedBooking(tx, places, id);
  if (row.userId !== userId)
    throw new VenueError(403, "VENUE_FORBIDDEN", "Only the organizer can share this booking");
  const target = { targetType: input.targetType, targetId: input.targetId };
  if (!input.shared) {
    await tx.venueOpenMatchShare.deleteMany({ where: { bookingId: id, ...target } });
    return { shared: false };
  }
  requireLive(row, now);
  await getVenueListing(tx, places, row.listingId);
  if (!row.openMatch?.open || row.openMatch._count.participants >= row.openMatch.spotLimit)
    throw new VenueError(409, "VENUE_OPEN_MATCH_CLOSED", "No open spots to share");
  await tx.venueOpenMatchShare.upsert({
    where: { bookingId_targetType_targetId: { bookingId: id, ...target } },
    create: { bookingId: id, ...target },
    update: {},
  });
  return { shared: true };
}
export async function listVenueOpenMatchShares(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
) {
  const row = await tx.venueBooking.findFirst({ where: { id, userId }, select: { id: true } });
  if (!row) throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
  return {
    targets: await tx.venueOpenMatchShare.findMany({
      where: { bookingId: id },
      select: { targetType: true, targetId: true },
    }),
  };
}
export async function listCommunityOpenMatches(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  target: VenueOpenMatchGroupQuery,
  now: Date,
) {
  const rows = await tx.venueBooking.findMany({
    where: {
      ...activeWhere(places, now),
      openMatch: { is: { open: true, shares: { some: target } } },
    },
    include: { ...matchInclude, listing: { select: { placeId: true } } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: 40,
  });
  const locations = await places.project(tx, [
    ...new Set(rows.flatMap(({ listing }) => (listing.placeId ? [listing.placeId] : []))),
  ]);
  return {
    matches: rows
      .map((row) => {
        const place = row.listing.placeId ? locations.get(row.listing.placeId) : undefined;
        return {
          ...card(row, now),
          coverUrl: place?.imageUrl ?? null,
          placeName: place?.name ?? null,
        };
      })
      .filter(({ remaining }) => remaining > 0),
  };
}

export async function venueOpenMatchParticipantAnswers(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  id: string,
) {
  const access = await tx.venueBooking.findFirst({
    where: { id, listing: managedVenueWhere(places, userId) },
    select: { id: true },
  });
  if (!access)
    throw new VenueError(
      403,
      "VENUE_FORBIDDEN",
      "Only the venue manager can read participant equipment and safety answers",
    );
  const rows = await tx.venueOpenMatchParticipant.findMany({
    where: { bookingId: id, leftAt: null },
    orderBy: { joinedAt: "asc" },
    select: { answers: true },
    take: 499,
  });
  return {
    participants: rows.map(({ answers }) => ({
      answers: answers as unknown as VenueGuestAnswer[],
    })),
  };
}
