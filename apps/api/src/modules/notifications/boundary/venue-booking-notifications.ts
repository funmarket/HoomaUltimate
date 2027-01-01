import type { Prisma } from "@hooma/database";

export type VenueNotification = {
  recipientUserId: string;
  actorUserId: string;
  revision: number;
} & (
  | {
      type: "VENUE_BOOKING_REQUESTED" | "VENUE_BOOKING_UPDATED" | "VENUE_OPEN_MATCH_UPDATED";
      bookingId: string;
    }
  | { type: "VENUE_HOST_REQUESTED" | "VENUE_HOST_DECIDED"; listingId: string }
);

export type VenueBookingNotificationWriter = (
  tx: Prisma.TransactionClient,
  input: VenueNotification,
) => Promise<void>;
