import type { VenuePlace } from "@hooma/contracts/venues";
import type { Prisma } from "@hooma/database";

/** Places owns publication, operational geography, and active ownership authority. */
export interface VenuePlacesReader {
  eligibleWhere(verifiedOwner?: string | true): Prisma.PlaceWhereInput;
  draftWhere(submitterId: string): Prisma.PlaceWhereInput;
  list(
    tx: Prisma.TransactionClient,
    where: Prisma.PlaceWhereInput,
    after?: string,
  ): Promise<VenuePlace[]>;
  project(
    tx: Prisma.TransactionClient,
    ids: string[],
    draftOwnerId?: string,
  ): Promise<Map<string, VenuePlace>>;
  lock(tx: Prisma.TransactionClient, placeId: string): Promise<void>;
  /** The caller holds the Place lock; repair only a submitter's own pending registration. */
  initializeDraftTimezone(
    tx: Prisma.TransactionClient,
    placeId: string,
    submitterId: string,
  ): Promise<void>;
  publicationGalleryReady(tx: Prisma.TransactionClient, placeId: string): Promise<boolean>;
  activeOwnerIds(tx: Prisma.TransactionClient, placeId: string): Promise<string[]>;
}
