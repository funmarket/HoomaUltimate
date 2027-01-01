import type { Prisma } from "@hooma/database";

export type VenueBookingNotificationWriter = (
  tx: Prisma.TransactionClient,
  input: {
    recipientUserId: string;
    actorUserId: string;
    bookingId: string;
    revision: number;
    type: "VENUE_BOOKING_REQUESTED" | "VENUE_BOOKING_UPDATED";
  },
) => Promise<void>;
