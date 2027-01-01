import type { Prisma } from "@hooma/database";
import {
  venueGuestAnswerSnapshot,
  venueGuestQuestions,
  openMatchRemaining,
  canOpenVenueMatch,
  venueClassPack,
  venueGymAccess,
  venueCreditSummary,
  venueQuoteInputSchema,
  venueBookingStatusAt,
  venueRequestExpiry,
} from "@hooma/contracts/venues";
import type {
  VenueBooking,
  VenueBookingInput,
  VenueBookingQuery,
  VenueBookingRequest,
  VenueBookingUpdate,
  VenueGuestPolicy,
  VenueCreditPlan,
} from "@hooma/contracts/venues";
import { VenueError } from "../domain/venue-error.js";
import type { VenueBookingNotificationWriter } from "../../notifications/boundary/venue-booking-notifications.js";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import {
  requireVenueRequestAllowance,
  venueBookingTarget,
} from "../domain/venue-booking-policy.js";
import { requireVenueHostApproval } from "../domain/venue-host-policy.js";
import { holdingVenueBooking, lockVenueMember } from "./venue-booking-holds.persistence.js";
import { getCurrentVenueQuote } from "./venue-availability.persistence.js";
import { getVenueListing, managedVenueWhere, venuePageSize } from "./venue-listings.persistence.js";
import { classCreditSource } from "./venue-credit-eligibility.persistence.js";
import { lockVenueWriting } from "./venue-management.persistence.js";

export type BookingRow = Prisma.VenueBookingGetPayload<Record<string, never>>;
export type BookingFacts = Pick<
  VenueBooking,
  | "listingTitle"
  | "optionName"
  | "timezone"
  | "units"
  | "currency"
  | "totalMinor"
  | "lines"
  | "instructions"
  | "notes"
  | "contactPhone"
  | "guestAnswers"
> & {
  optionId: string;
  extraIds: string[];
  exclusive: boolean;
  resourceCapacity: number;
  participantQuestions?: ReturnType<typeof venueGuestQuestions>["equipment"];
  safety?: VenueGuestPolicy | null;
  openMatchEligible?: boolean;
  credit?: VenueCreditPlan;
  packSessionMinutes?: number;
};

export function bookingRequestsInclude(now: Date) {
  return {
    _count: {
      select: {
        gymVisits: true as const,
        creditBookings: { where: holdingVenueBooking(now) },
      },
    },
    openMatch: { include: { _count: { select: { participants: { where: { leftAt: null } } } } } },
    requests: {
      orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
      take: 12,
    },
  } satisfies Prisma.VenueBookingInclude;
}

export type BookingWithRequests = Prisma.VenueBookingGetPayload<{
  include: ReturnType<typeof bookingRequestsInclude>;
}>;

function projectRequest(request: BookingWithRequests["requests"][number]): VenueBookingRequest {
  return {
    id: request.id,
    kind: request.kind,
    status: request.status,
    message: request.message,
    additionalUnits: request.additionalUnits,
    endsAt: request.proposedEndsAt?.toISOString() ?? null,
    addedMinor: request.addedMinor === null ? null : Number(request.addedMinor),
    totalMinor: request.totalMinor === null ? null : Number(request.totalMinor),
  };
}

export function bookingSummary(row: BookingWithRequests, now: Date): VenueBooking {
  const details = row.details as unknown as BookingFacts;
  return {
    id: row.id,
    listingId: row.listingId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    quantity: row.quantity,
    paymentMethod: row.paymentMethod,
    status: venueBookingStatusAt(row, now),
    revision: row.revision,
    listingTitle: details.listingTitle,
    optionName: details.optionName,
    timezone: details.timezone,
    units: details.units,
    currency: details.currency,
    totalMinor: details.totalMinor,
    lines: details.lines,
    instructions: details.instructions,
    notes: details.notes,
    contactPhone: details.contactPhone,
    guestAnswers: details.guestAnswers ?? [],
    canOpenMatch: Boolean(details.openMatchEligible && row.quantity > 1),
    creditSourceId: row.creditSourceId,
    credit:
      details.credit && ["PENDING", "CONFIRMED"].includes(venueBookingStatusAt(row, now))
        ? venueCreditSummary(
            details.credit,
            details.credit.kind === "CLASS_PACK"
              ? 1 + row._count.creditBookings
              : row._count.gymVisits,
          )
        : null,
    openMatch: row.openMatch
      ? {
          spotLimit: row.openMatch.spotLimit,
          joined: row.openMatch._count.participants,
          open: row.openMatch.open,
          remaining: openMatchRemaining(
            row.openMatch.spotLimit,
            row.openMatch._count.participants,
            row.openMatch.open,
          ),
        }
      : null,
    requests: row.requests.map(projectRequest),
  };
}

/** The customer writes to whoever listed it; a manager writes to the customer. */
function withCounterpart(
  row: BookingWithRequests & { listing: { publisherUserId: string } },
  userId: string,
  now: Date,
) {
  const other = row.userId === userId ? row.listing.publisherUserId : row.userId;
  return {
    booking: bookingSummary(row, now),
    counterpartUserId: other === userId ? null : other,
  };
}

function bookingReadInclude(now: Date) {
  return {
    ...bookingRequestsInclude(now),
    listing: { select: { publisherUserId: true as const } },
  } satisfies Prisma.VenueBookingInclude;
}

function scopeForBooking(
  places: VenuePlacesReader,
  userId: string,
  scope: VenueBookingQuery["scope"],
) {
  return scope === "owner" ? { listing: managedVenueWhere(places, userId) } : { userId };
}

export async function getVenueBooking(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  id: string,
  now: Date,
) {
  const row = await tx.venueBooking.findFirst({
    where: { id, OR: [{ userId }, { listing: managedVenueWhere(places, userId) }] },
    include: bookingReadInclude(now),
  });
  if (!row) throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
  return {
    ...withCounterpart(row, userId, now),
    viewerRole: row.userId === userId ? ("CUSTOMER" as const) : ("OWNER" as const),
  };
}

export async function listVenueBookings(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  query: VenueBookingQuery,
  now: Date,
) {
  const rows = await tx.venueBooking.findMany({
    where: scopeForBooking(places, userId, query.scope),
    // Newest first, so a venue sees the latest requests without paging.
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
    take: venuePageSize + 1,
    include: bookingReadInclude(now),
  });
  const page = rows.slice(0, venuePageSize).map((row) => withCounterpart(row, userId, now));
  return { page, nextCursor: rows.length > venuePageSize ? page.at(-1)!.booking.id : null };
}

export async function notifyManagers(
  tx: Prisma.TransactionClient,
  notify: VenueBookingNotificationWriter,
  places: VenuePlacesReader,
  actorUserId: string,
  booking: BookingRow,
  listing: { kind: string; placeId: string | null; publisherUserId: string },
  type: "VENUE_BOOKING_REQUESTED" | "VENUE_BOOKING_UPDATED",
) {
  const managerIds =
    listing.kind === "CLASS" || !listing.placeId
      ? [listing.publisherUserId]
      : await places.activeOwnerIds(tx, listing.placeId);
  for (const recipientUserId of managerIds) {
    await notify(tx, {
      recipientUserId,
      actorUserId,
      bookingId: booking.id,
      revision: booking.revision,
      type,
    });
  }
}

/** Tells everyone who joined the customer's open match that the session they planned changed. */
export async function notifyParticipants(
  tx: Prisma.TransactionClient,
  notify: VenueBookingNotificationWriter,
  actorUserId: string,
  booking: Pick<BookingRow, "id" | "revision">,
) {
  const participants = await tx.venueOpenMatchParticipant.findMany({
    where: { bookingId: booking.id, leftAt: null },
    select: { userId: true },
  });
  for (const { userId } of participants) {
    await notify(tx, {
      recipientUserId: userId,
      actorUserId,
      bookingId: booking.id,
      revision: booking.revision,
      type: "VENUE_OPEN_MATCH_UPDATED",
    });
  }
}

async function requireAllowance(
  tx: Prisma.TransactionClient,
  userId: string,
  listingId: string,
  now: Date,
) {
  // Sessions already paid for through a pack are not speculative requests.
  const undecided = {
    userId,
    status: "PENDING" as const,
    expiresAt: { gt: now },
    creditSourceId: null,
  };
  const total = await tx.venueBooking.count({ where: undecided });
  const listing = await tx.venueBooking.count({ where: { ...undecided, listingId } });
  requireVenueRequestAllowance({ listing, total });
}

function matchesOriginalBooking(booking: BookingRow, listingId: string, input: VenueBookingInput) {
  const saved = booking.details as unknown as BookingFacts;
  return (
    booking.listingId === listingId &&
    booking.quoteId === input.quoteId &&
    booking.paymentMethod === input.paymentMethod &&
    saved.notes === input.notes &&
    saved.contactPhone === (input.contactPhone ?? null) &&
    JSON.stringify(
      Object.entries(input.guestAnswers ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    ) ===
      JSON.stringify(
        (saved.guestAnswers ?? [])
          .map(({ id, value }) => [id, value] as const)
          .sort(([a], [b]) => a.localeCompare(b)),
      )
  );
}

export async function bookVenue(
  tx: Prisma.TransactionClient,
  notify: VenueBookingNotificationWriter,
  places: VenuePlacesReader,
  userId: string,
  listingId: string,
  input: VenueBookingInput,
  getNow: () => Date,
) {
  const now = getNow();
  await lockVenueMember(tx, userId);
  const existing = await tx.venueBooking.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
    include: bookingRequestsInclude(now),
  });
  if (existing) {
    if (!matchesOriginalBooking(existing, listingId, input)) {
      throw new VenueError(
        409,
        "VENUE_BOOKING_KEY_REUSED",
        "This request key was already used for a different booking",
      );
    }
    return { booking: bookingSummary(existing, now), created: false };
  }

  const locked = await lockVenueWriting(tx, places, listingId);
  const storedQuote = await tx.venueQuote.findUnique({ where: { id: input.quoteId } });
  const quoteSelection = storedQuote ? venueQuoteInputSchema.parse(storedQuote.selection) : null;
  const creditSource = quoteSelection?.creditSourceId
    ? await classCreditSource(tx, places, userId, quoteSelection.creditSourceId, now)
    : null;
  const listing = creditSource
    ? creditSource.listing
    : await getVenueListing(tx, places, listingId);
  if (listing.id !== listingId)
    throw new VenueError(409, "VENUE_QUOTE_STALE", "Review a new quote");
  if (!creditSource) await requireAllowance(tx, userId, listingId, now);
  const timezone = listing.timezone;
  if (!timezone) throw new VenueError(404, "VENUE_NOT_FOUND", "Venue listing not found");
  if (!creditSource && !listing.paymentMethods.includes(input.paymentMethod)) {
    throw new VenueError(400, "VENUE_INVALID_PAYMENT", "Select an offered payment method");
  }
  const consumed = await tx.venueBooking.findUnique({
    where: { quoteId: input.quoteId },
    select: { id: true },
  });
  if (consumed) throw new VenueError(409, "VENUE_QUOTE_STALE", "Review a new quote before booking");
  const { estimate, facts, selection, slot } = await getCurrentVenueQuote(
    tx,
    listing,
    input.quoteId,
    now,
    creditSource,
  );
  if (
    creditSource &&
    (selection.optionId !== creditSource.details.optionId ||
      selection.quantity !== creditSource.row.quantity ||
      selection.units !== 1 ||
      selection.extraIds.length ||
      selection.bundle ||
      selection.openSpots)
  )
    throw new VenueError(409, "VENUE_CREDIT_UNAVAILABLE", "Select the purchased class session");
  if (!input.contactPhone)
    throw new VenueError(400, "VENUE_INVALID_GUEST_DETAILS", "Provide a contact phone number");
  const guestAnswers = venueGuestAnswerSnapshot(
    listing,
    selection.extraIds,
    input.guestAnswers ?? {},
  );
  if (!guestAnswers)
    throw new VenueError(
      400,
      "VENUE_INVALID_GUEST_DETAILS",
      "Complete the current activity and equipment questions",
    );
  const participantQuestions = venueGuestQuestions(listing, selection.extraIds).equipment.map(
    ({ id, label, options, min, max }) => ({
      id,
      label,
      ...(options ? { options: [...options] } : {}),
      ...(min === undefined ? {} : { min }),
      ...(max === undefined ? {} : { max }),
    }),
  );
  const pack = selection.bundle ? venueClassPack(listing, facts.option) : null;
  const credit = pack
    ? { kind: "CLASS_PACK" as const, limit: pack.count }
    : venueGymAccess(facts.option.unit)
      ? {
          kind: "GYM_ACCESS" as const,
          limit:
            facts.option.unit === "VISIT_PACK"
              ? facts.option.includedVisits!
              : facts.option.unit === "DAY_PASS"
                ? 1
                : null,
          ...(listing.attributes["access-window"] === "Off-peak"
            ? {
                accessFrom: String(listing.attributes["access-from"]),
                accessUntil: String(listing.attributes["access-until"]),
              }
            : {}),
        }
      : undefined;
  const details = {
    ...(credit ? { credit } : {}),
    ...(pack ? { packSessionMinutes: facts.option.durationMinutes } : {}),
    participantQuestions,
    openMatchEligible: canOpenVenueMatch(listing, facts.option),
    safety: listing.safety
      ? {
          flags: [...listing.safety.flags],
          ...(listing.safety.minimumAge === undefined
            ? {}
            : { minimumAge: listing.safety.minimumAge }),
          ...(listing.safety.instructions === undefined
            ? {}
            : { instructions: listing.safety.instructions }),
        }
      : null,
    guestAnswers: guestAnswers.map(({ id, label, kind, value }) => ({ id, label, kind, value })),
    listingTitle: listing.title,
    optionName: facts.option.name,
    timezone,
    units: selection.units,
    currency: estimate.currency,
    totalMinor: estimate.totalMinor,
    lines: estimate.lines,
    instructions: (locked.details as { instructions?: string }).instructions ?? "",
    notes: input.notes,
    contactPhone: input.contactPhone ?? null,
    optionId: facts.option.id,
    extraIds: selection.extraIds,
    exclusive: facts.resource.exclusive,
    resourceCapacity: facts.resource.capacity,
  };
  const row = await tx.venueBooking.create({
    data: {
      listingId,
      userId,
      quoteId: input.quoteId,
      idempotencyKey: input.idempotencyKey,
      resourceKey: facts.resourceKey,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      quantity: selection.quantity,
      paymentMethod: input.paymentMethod,
      createdAt: now,
      expiresAt: venueRequestExpiry(now, slot.startsAt),
      details,
      ...(creditSource ? { creditSourceId: creditSource.row.id } : {}),
      ...(selection.openSpots
        ? { openMatch: { create: { spotLimit: selection.openSpots, participantQuestions } } }
        : {}),
    },
    include: bookingRequestsInclude(now),
  });
  if (creditSource)
    await tx.venueBooking.update({
      where: { id: creditSource.row.id },
      data: { revision: { increment: 1 } },
    });
  await tx.venueQuote.deleteMany({ where: { id: input.quoteId } });
  await notifyManagers(tx, notify, places, userId, row, locked, "VENUE_BOOKING_REQUESTED");
  return { booking: bookingSummary(row, now), created: true };
}

export async function changeVenueBooking(
  tx: Prisma.TransactionClient,
  notify: VenueBookingNotificationWriter,
  places: VenuePlacesReader,
  userId: string,
  id: string,
  input: VenueBookingUpdate,
  getNow: () => Date,
) {
  const reference = await tx.venueBooking.findUnique({
    where: { id },
    select: { listingId: true },
  });
  if (!reference) throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
  const locked = await lockVenueWriting(tx, places, reference.listingId);
  const current = await tx.venueBooking.findUniqueOrThrow({ where: { id } });
  const isCustomer = current.userId === userId;
  const isManager = Boolean(
    await tx.venueListing.count({
      where: { id: current.listingId, AND: [managedVenueWhere(places, userId)] },
    }),
  );
  const now = getNow();
  const status = venueBookingTarget(current, input, isCustomer, isManager, now);
  if (status === "CONFIRMED") requireVenueHostApproval(locked);
  if (
    status === "CANCELLED" &&
    !current.creditSourceId &&
    (await tx.venueBooking.count({
      where: { creditSourceId: id, endsAt: { gt: now }, AND: [holdingVenueBooking(now)] },
    }))
  )
    throw new VenueError(
      409,
      "VENUE_CREDIT_UNAVAILABLE",
      "Cancel remaining reserved sessions before cancelling the pack",
    );
  if (status === "CANCELLED" || status === "DECLINED") {
    await tx.venueChangeRequest.updateMany({
      where: { bookingId: id, status: "PENDING" },
      data: { status: "CANCELLED", resolvedByUserId: userId, resolvedAt: now },
    });
  }
  const booking = await tx.venueBooking.update({
    where: { id },
    data: { status, revision: { increment: 1 } },
    include: bookingRequestsInclude(now),
  });
  if (current.creditSourceId)
    await tx.venueBooking.update({
      where: { id: current.creditSourceId },
      data: { revision: { increment: 1 } },
    });
  await tx.venueBookingChange.create({
    data: {
      bookingId: id,
      actorUserId: userId,
      revision: booking.revision,
      fromStatus: current.status,
      toStatus: status,
    },
  });
  if (status !== "CONFIRMED") await notifyParticipants(tx, notify, userId, booking);
  if (isCustomer) {
    await notifyManagers(tx, notify, places, userId, booking, locked, "VENUE_BOOKING_UPDATED");
  } else {
    await notify(tx, {
      recipientUserId: current.userId,
      actorUserId: userId,
      bookingId: booking.id,
      revision: booking.revision,
      type: "VENUE_BOOKING_UPDATED",
    });
  }
  return bookingSummary(booking, now);
}
