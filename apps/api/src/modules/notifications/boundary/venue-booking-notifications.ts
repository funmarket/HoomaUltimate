import type { Prisma } from "@hooma/database";

export type VenueNotification = {
  recipientUserId: string;
  actorUserId: string;
  revision: number;
} & (
  | {
      type:
        | "VENUE_BOOKING_REQUESTED"
        | "VENUE_BOOKING_UPDATED"
        | "VENUE_OPEN_MATCH_UPDATED"
        | "VENUE_OPEN_MATCH_INVITED";
      bookingId: string;
    }
  | { type: "VENUE_HOST_REQUESTED" | "VENUE_HOST_DECIDED"; listingId: string }
);

/** A person is invited to a match once, and one match sends a bounded number of invitations. */
export type VenueNotificationRefusal = "DUPLICATE" | "LIMIT";
export const VENUE_MATCH_INVITATION_LIMIT = 30;

export type VenueBookingNotificationWriter = (
  tx: Prisma.TransactionClient,
  input: VenueNotification,
) => Promise<void | VenueNotificationRefusal>;
