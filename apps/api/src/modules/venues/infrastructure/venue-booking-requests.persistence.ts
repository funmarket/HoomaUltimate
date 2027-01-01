import type { Prisma } from "@hooma/database";
import type {
  VenueBookingRequestInput,
  VenueBookingRequestUpdate,
  VenueExtensionPreviewInput,
  VenueExtensionPreview,
} from "@hooma/contracts/venues";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import type { VenueBookingNotificationWriter } from "../../notifications/boundary/venue-booking-notifications.js";
import { VenueError } from "../domain/venue-error.js";
import { evaluateVenueQuote } from "./venue-availability.persistence.js";
import {
  bookingRequestsInclude,
  bookingSummary,
  notifyManagers,
  type BookingFacts,
  type BookingRow,
} from "./venue-bookings.persistence.js";
import {
  managedVenueWhere,
  projectVenueListings,
  type VenueListingRow,
} from "./venue-listings.persistence.js";
import { lockVenueWriting } from "./venue-management.persistence.js";

async function lockBookingRequest(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  bookingId: string,
  revision: number,
  userId: string,
  management: boolean,
  now: () => Date,
) {
  const reference = await tx.venueBooking.findUnique({
    where: { id: bookingId },
    select: { listingId: true, userId: true },
  });
  if (!reference || (!management && reference.userId !== userId)) {
    throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
  }
  const listing = await lockVenueWriting(tx, places, reference.listingId);
  if (
    management &&
    !(await tx.venueListing.count({
      where: { id: listing.id, AND: [managedVenueWhere(places, userId)] },
    }))
  )
    throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");

  const booking = await tx.venueBooking.findUniqueOrThrow({ where: { id: bookingId } });
  if (booking.revision !== revision) {
    throw new VenueError(409, "VENUE_BOOKING_CHANGED", "Booking changed. Reload before continuing");
  }
  if ((booking.status !== "PENDING" && booking.status !== "CONFIRMED") || booking.endsAt <= now()) {
    throw new VenueError(409, "VENUE_BOOKING_TRANSITION", "The booking is closed to requests");
  }
  return { booking, listing };
}

async function extensionEstimate(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  row: VenueListingRow,
  booking: BookingRow,
  additionalUnits: number,
) {
  if (booking.status !== "CONFIRMED") {
    throw new VenueError(
      409,
      "VENUE_BOOKING_TRANSITION",
      "Only a confirmed booking can be extended",
    );
  }
  const [listing] = await projectVenueListings(tx, places, [row], false);
  const details = booking.details as unknown as BookingFacts;
  if (details.credit || booking.creditSourceId)
    throw new VenueError(
      409,
      "VENUE_BOOKING_TRANSITION",
      "Use the purchased pack or book a separate plan",
    );
  const units = details.units + additionalUnits;
  const { slot, estimate } = await evaluateVenueQuote(
    tx,
    listing!,
    {
      optionId: details.optionId,
      startsAt: booking.startsAt.toISOString(),
      units,
      quantity: booking.quantity,
      extraIds: details.extraIds,
    },
    new Date(booking.startsAt.getTime() - 1),
    booking.id,
  );
  const addedMinor = estimate.totalMinor - details.totalMinor;
  if (slot.endsAt <= booking.endsAt || estimate.currency !== details.currency || addedMinor < 0) {
    throw new VenueError(409, "VENUE_QUOTE_STALE", "The proposed extension has changed");
  }
  return {
    endsAt: slot.endsAt,
    addedMinor,
    estimate,
    details,
    units,
    maxAdditionalUnits:
      (listing!.options.find((option) => option.id === details.optionId)?.maxUnits ?? 0) -
      details.units,
  };
}

export async function previewVenueBookingExtension(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  bookingId: string,
  userId: string,
  input: VenueExtensionPreviewInput,
  now: () => Date,
): Promise<VenueExtensionPreview> {
  const { booking, listing } = await lockBookingRequest(
    tx,
    places,
    bookingId,
    input.revision,
    userId,
    false,
    now,
  );
  if (
    await tx.venueChangeRequest.count({
      where: { bookingId, kind: "EXTENSION", status: "PENDING" },
    })
  )
    throw new VenueError(409, "VENUE_REQUEST_PENDING", "A request of this type is already pending");
  const extension = await extensionEstimate(tx, places, listing, booking, input.additionalUnits);
  return {
    additionalUnits: input.additionalUnits,
    maxAdditionalUnits: extension.maxAdditionalUnits,
    endsAt: extension.endsAt.toISOString(),
    addedMinor: extension.addedMinor,
    totalMinor: extension.estimate.totalMinor,
  };
}

export async function requestVenueBookingChange(
  tx: Prisma.TransactionClient,
  notify: VenueBookingNotificationWriter,
  places: VenuePlacesReader,
  bookingId: string,
  userId: string,
  input: VenueBookingRequestInput,
  now: () => Date,
) {
  const { booking, listing } = await lockBookingRequest(
    tx,
    places,
    bookingId,
    input.revision,
    userId,
    false,
    now,
  );
  const pending = await tx.venueChangeRequest.count({
    where: { bookingId, kind: input.kind, status: "PENDING" },
  });
  if (pending)
    throw new VenueError(409, "VENUE_REQUEST_PENDING", "A request of this type is already pending");
  if (input.kind === "EXTENSION") {
    const extension = await extensionEstimate(tx, places, listing, booking, input.additionalUnits);
    if (
      (input.expectedTotalMinor !== undefined &&
        input.expectedTotalMinor !== extension.estimate.totalMinor) ||
      (input.expectedEndsAt !== undefined &&
        input.expectedEndsAt !== extension.endsAt.toISOString())
    )
      throw new VenueError(409, "VENUE_QUOTE_STALE", "The proposed extension has changed");
    await tx.venueChangeRequest.create({
      data: {
        bookingId,
        kind: input.kind,
        additionalUnits: input.additionalUnits,
        proposedEndsAt: extension.endsAt,
        addedMinor: extension.addedMinor,
        totalMinor: extension.estimate.totalMinor,
      },
    });
  } else {
    await tx.venueChangeRequest.create({
      data: { bookingId, kind: input.kind, message: input.message },
    });
  }

  const updated = await tx.venueBooking.update({
    where: { id: bookingId },
    data: { revision: { increment: 1 } },
    include: bookingRequestsInclude,
  });
  await notifyManagers(tx, notify, places, userId, updated, listing, "VENUE_BOOKING_UPDATED");
  return bookingSummary(updated);
}

export async function decideVenueBookingChange(
  tx: Prisma.TransactionClient,
  notify: VenueBookingNotificationWriter,
  places: VenuePlacesReader,
  bookingId: string,
  requestId: string,
  userId: string,
  input: VenueBookingRequestUpdate,
  now: () => Date,
) {
  const { booking, listing } = await lockBookingRequest(
    tx,
    places,
    bookingId,
    input.revision,
    userId,
    true,
    now,
  );
  const request = await tx.venueChangeRequest.findFirst({ where: { id: requestId, bookingId } });
  if (!request) throw new VenueError(404, "VENUE_REQUEST_NOT_FOUND", "Booking request not found");
  if (
    request.status !== "PENDING" ||
    (input.status === "APPROVED" && request.kind !== "EXTENSION") ||
    (input.status === "FOLLOW_UP" && request.kind !== "CUSTOM")
  ) {
    throw new VenueError(
      409,
      "VENUE_BOOKING_TRANSITION",
      "This decision is unavailable for the request",
    );
  }

  const bookingUpdate: Prisma.VenueBookingUpdateInput = { revision: { increment: 1 } };
  if (input.status === "APPROVED") {
    const extension = await extensionEstimate(
      tx,
      places,
      listing,
      booking,
      request.additionalUnits!,
    );
    if (
      request.proposedEndsAt?.getTime() !== extension.endsAt.getTime() ||
      request.addedMinor !== BigInt(extension.addedMinor) ||
      request.totalMinor !== BigInt(extension.estimate.totalMinor)
    ) {
      throw new VenueError(409, "VENUE_QUOTE_STALE", "The proposed extension has changed");
    }
    bookingUpdate.endsAt = extension.endsAt;
    // Preserve the canonical private guest snapshot without treating interface types as database JSON.
    const { guestAnswers, participantQuestions, safety, credit, ...facts } = extension.details;
    bookingUpdate.details = {
      ...facts,
      ...(credit
        ? {
            credit: {
              kind: credit.kind,
              limit: credit.limit,
              ...(credit.accessFrom ? { accessFrom: credit.accessFrom } : {}),
              ...(credit.accessUntil ? { accessUntil: credit.accessUntil } : {}),
            },
          }
        : {}),
      ...(safety
        ? {
            safety: {
              flags: [...safety.flags],
              ...(safety.minimumAge === undefined ? {} : { minimumAge: safety.minimumAge }),
              ...(safety.instructions === undefined ? {} : { instructions: safety.instructions }),
            },
          }
        : {}),
      ...(guestAnswers
        ? {
            guestAnswers: guestAnswers.map(({ id, label, kind, value }) => ({
              id,
              label,
              kind,
              value,
            })),
          }
        : {}),
      ...(participantQuestions
        ? {
            participantQuestions: participantQuestions.map(({ id, label, options, min, max }) => ({
              id,
              label,
              ...(options ? { options: [...options] } : {}),
              ...(min === undefined ? {} : { min }),
              ...(max === undefined ? {} : { max }),
            })),
          }
        : {}),
      units: extension.units,
      totalMinor: extension.estimate.totalMinor,
      lines: extension.estimate.lines,
    };
  }
  await tx.venueChangeRequest.update({
    where: { id: requestId },
    data: { status: input.status, resolvedByUserId: userId, resolvedAt: now() },
  });
  const updated = await tx.venueBooking.update({
    where: { id: bookingId },
    data: bookingUpdate,
    include: bookingRequestsInclude,
  });
  await notify(tx, {
    recipientUserId: booking.userId,
    actorUserId: userId,
    bookingId,
    revision: updated.revision,
    type: "VENUE_BOOKING_UPDATED",
  });
  return bookingSummary(updated);
}
