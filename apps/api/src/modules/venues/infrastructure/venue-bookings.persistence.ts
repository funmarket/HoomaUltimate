import { Prisma } from "@hooma/database";
import {
  venueGuestAnswerSnapshot,
  venueGuestQuestions,
  openMatchRemaining,
  canOpenVenueMatch,
  venueClassPack,
  venueGymAccess,
  venueCreditSummary,
  venueQuoteInputSchema,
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
import { venueBookingTarget } from "../domain/venue-booking-policy.js";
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

export const bookingRequestsInclude = {
  _count: {
    select: {
      gymVisits: true,
      creditBookings: { where: { status: { in: ["PENDING", "CONFIRMED"] } } },
    },
  },
  openMatch: { include: { _count: { select: { participants: { where: { leftAt: null } } } } } },
  requests: {
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 12,
  },
} satisfies Prisma.VenueBookingInclude;

export type BookingWithRequests = Prisma.VenueBookingGetPayload<{
  include: typeof bookingRequestsInclude;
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

export function bookingSummary(row: BookingWithRequests): VenueBooking {
  const details = row.details as unknown as BookingFacts;
  return {
    id: row.id,
    listingId: row.listingId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    quantity: row.quantity,
    paymentMethod: row.paymentMethod,
    status: row.status,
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
      details.credit && row.status !== "CANCELLED" && row.status !== "DECLINED"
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
) {
  const row = await tx.venueBooking.findFirst({
    where: { id, OR: [{ userId }, { listing: managedVenueWhere(places, userId) }] },
    include: bookingRequestsInclude,
  });
  if (!row) throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
  return {
    booking: bookingSummary(row),
    viewerRole: row.userId === userId ? ("CUSTOMER" as const) : ("OWNER" as const),
  };
}

export async function listVenueBookings(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  query: VenueBookingQuery,
) {
  const rows = await tx.venueBooking.findMany({
    where: {
      ...scopeForBooking(places, userId, query.scope),
      ...(query.after ? { id: { gt: query.after } } : {}),
    },
    orderBy: { id: "asc" },
    take: venuePageSize + 1,
    include: bookingRequestsInclude,
  });
  const bookings = rows.slice(0, venuePageSize).map(bookingSummary);
  return { bookings, nextCursor: rows.length > venuePageSize ? bookings.at(-1)!.id : null };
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
  // Serializes the same key even if a retry targets another listing or canonical Place.
  const key = JSON.stringify(["venue-booking", userId, input.idempotencyKey]);
  await tx.$queryRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text AS "locked"`,
  );
  const existing = await tx.venueBooking.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
    include: bookingRequestsInclude,
  });
  if (existing) {
    if (!matchesOriginalBooking(existing, listingId, input)) {
      throw new VenueError(
        409,
        "VENUE_BOOKING_KEY_REUSED",
        "This request key was already used for a different booking",
      );
    }
    return { booking: bookingSummary(existing), created: false };
  }

  const locked = await lockVenueWriting(tx, places, listingId);
  const storedQuote = await tx.venueQuote.findUnique({ where: { id: input.quoteId } });
  const quoteSelection = storedQuote ? venueQuoteInputSchema.parse(storedQuote.selection) : null;
  const creditSource = quoteSelection?.creditSourceId
    ? await classCreditSource(tx, places, userId, quoteSelection.creditSourceId)
    : null;
  const listing = creditSource
    ? creditSource.listing
    : await getVenueListing(tx, places, listingId);
  if (listing.id !== listingId)
    throw new VenueError(409, "VENUE_QUOTE_STALE", "Review a new quote");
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
    getNow(),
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
      details,
      ...(creditSource ? { creditSourceId: creditSource.row.id } : {}),
      ...(selection.openSpots
        ? { openMatch: { create: { spotLimit: selection.openSpots, participantQuestions } } }
        : {}),
    },
    include: bookingRequestsInclude,
  });
  if (creditSource)
    await tx.venueBooking.update({
      where: { id: creditSource.row.id },
      data: { revision: { increment: 1 } },
    });
  await tx.venueQuote.deleteMany({ where: { id: input.quoteId } });
  await notifyManagers(tx, notify, places, userId, row, locked, "VENUE_BOOKING_REQUESTED");
  return { booking: bookingSummary(row), created: true };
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
  const status = venueBookingTarget(current, input, isCustomer, isManager, getNow());
  if (
    status === "CANCELLED" &&
    !current.creditSourceId &&
    (await tx.venueBooking.count({
      where: { creditSourceId: id, status: { in: ["PENDING", "CONFIRMED"] } },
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
      data: { status: "CANCELLED", resolvedByUserId: userId, resolvedAt: getNow() },
    });
  }
  const booking = await tx.venueBooking.update({
    where: { id },
    data: { status, revision: { increment: 1 } },
    include: bookingRequestsInclude,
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
  return bookingSummary(booking);
}
