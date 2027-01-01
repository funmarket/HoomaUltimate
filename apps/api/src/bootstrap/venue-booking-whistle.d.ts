import type { Prisma } from "@hooma/database";

export function readVenueBookingWhistleParties(
  tx: Prisma.TransactionClient,
  bookingId: string,
  now?: Date,
): Promise<{
  listingId: string;
  bookerId: string;
  managerIds: string[];
  live: boolean;
} | null>;
