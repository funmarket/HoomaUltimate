import type { VenuePlace } from "@hooma/contracts/venues";
import type { Prisma } from "@hooma/database";

/** Places owns publication, operational geography, and active ownership authority. */
export interface VenuePlacesReader {
  eligibleWhere(verifiedOwner?: string | true): Prisma.PlaceWhereInput;
  list(
    tx: Prisma.TransactionClient,
    where: Prisma.PlaceWhereInput,
    after?: string,
  ): Promise<VenuePlace[]>;
  project(tx: Prisma.TransactionClient, ids: string[]): Promise<Map<string, VenuePlace>>;
  lock(tx: Prisma.TransactionClient, placeId: string): Promise<void>;
  activeOwnerIds(tx: Prisma.TransactionClient, placeId: string): Promise<string[]>;
}
