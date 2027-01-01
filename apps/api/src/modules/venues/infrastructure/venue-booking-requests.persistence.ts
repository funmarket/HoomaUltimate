import type { Prisma } from "@hooma/database";
import type {
  VenueBookingRequestInput,
  VenueBookingRequestUpdate,
  VenueExtensionPreviewInput,
  VenueExtensionPreview,
} from "@hooma/contracts/venues";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import type { VenueBookingNotificationWriter } from "../../notifications/boundary/venue-booking-notifications.js";
import { venueBookingStatusAt } from "@hooma/contracts/venues";
import { VenueError } from "../domain/venue-error.js";
import { requireVenueHostApproval } from "../domain/venue-host-policy.js";
import { venueExtensionTerms } from "../domain/venue-pricing.js";
import { evaluateVenueQuote } from "./venue-availability.persistence.js";
import {
  bookingRequestsInclude,
  bookingSummary,
  notifyManagers,
  notifyParticipants,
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
  const status = venueBookingStatusAt(booking, now());
  if ((status !== "PENDING" && status !== "CONFIRMED") || booking.endsAt <= now()) {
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
  now: Date,
) {
  requireVenueHostApproval(row);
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
  const { slot, facts, selection } = await evaluateVenueQuote(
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
    now,
    booking.id,
  );
  const terms = venueExtensionTerms(listing!, facts, slot, selection, details);
  if (slot.endsAt <= booking.endsAt || listing!.currency !== details.currency) {
    throw new VenueError(409, "VENUE_QUOTE_STALE", "The proposed extension has changed");
  }
  return {
    endsAt: slot.endsAt,
    ...terms,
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
  const extension = await extensionEstimate(
    tx,
    places,
    listing,
    booking,
    input.additionalUnits,
    now(),
  );
  return {
    additionalUnits: input.additionalUnits,
    maxAdditionalUnits: extension.maxAdditionalUnits,
    endsAt: extension.endsAt.toISOString(),
    addedMinor: extension.addedMinor,
    totalMinor: extension.totalMinor,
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
    const extension = await extensionEstimate(
      tx,
      places,
      listing,
      booking,
      input.additionalUnits,
      now(),
    );
    if (
      (input.expectedTotalMinor !== undefined &&
        input.expectedTotalMinor !== extension.totalMinor) ||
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
        totalMinor: extension.totalMinor,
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
    include: bookingRequestsInclude(now()),
  });
  await notifyManagers(tx, notify, places, userId, updated, listing, "VENUE_BOOKING_UPDATED");
  return bookingSummary(updated, now());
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
      now(),
    );
    if (
      request.proposedEndsAt?.getTime() !== extension.endsAt.getTime() ||
      request.addedMinor !== BigInt(extension.addedMinor) ||
      request.totalMinor !== BigInt(extension.totalMinor)
    ) {
      throw new VenueError(409, "VENUE_QUOTE_STALE", "The proposed extension has changed");
    }
    bookingUpdate.endsAt = extension.endsAt;
    bookingUpdate.details = {
      ...(booking.details as Prisma.JsonObject),
      units: extension.units,
      totalMinor: extension.totalMinor,
      lines: extension.lines,
    };
  }
  await tx.venueChangeRequest.update({
    where: { id: requestId },
    data: { status: input.status, resolvedByUserId: userId, resolvedAt: now() },
  });
  const updated = await tx.venueBooking.update({
    where: { id: bookingId },
    data: bookingUpdate,
    include: bookingRequestsInclude(now()),
  });
  await notify(tx, {
    recipientUserId: booking.userId,
    actorUserId: userId,
    bookingId,
    revision: updated.revision,
    type: "VENUE_BOOKING_UPDATED",
  });
  if (input.status === "APPROVED") await notifyParticipants(tx, notify, userId, updated);
  return bookingSummary(updated, now());
}
