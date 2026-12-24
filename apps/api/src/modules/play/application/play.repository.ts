import type {
  PlayLookingFor,
  PlayPlayerAvailabilityInput,
  PlayPlayerListingInput,
} from "@hooma/contracts/play";

export interface PlayPublicListingRow {
  readonly id: string;
  readonly userId: string;
  readonly lookingForGame: boolean;
  readonly lookingForTeam: boolean;
  readonly updatedAt: Date;
  readonly presentation: unknown;
}

export interface PlayPlayerListingTarget {
  readonly listingId: string;
  readonly userId: string;
}

/** The caller's own listing, published or not. */
export interface PlayMyListingRow {
  readonly id: string;
  readonly isPublished: boolean;
  readonly lookingForGame: boolean;
  readonly lookingForTeam: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PlayPlayerListingRepository {
  /** Published listings only. */
  listPublic(limit: number): Promise<{ items: PlayPublicListingRow[] }>;
  getMine(userId: string): Promise<PlayMyListingRow | null>;
  /** Sets only the given fields on the caller's one listing (created on first use). */
  setMyAvailability(userId: string, input: PlayPlayerAvailabilityInput): Promise<PlayMyListingRow>;
  /** Adapter for the retired exclusive value: publishes and sets exactly that one intention. */
  saveMyLegacyChoice(userId: string, input: PlayPlayerListingInput): Promise<PlayMyListingRow>;
  /** Whether the caller had a published listing that is now withdrawn. */
  unpublishMine(userId: string): Promise<boolean>;
  /** A published listing whose owner currently has the intention active. */
  resolveTarget(
    listingId: string,
    intention: PlayLookingFor,
  ): Promise<PlayPlayerListingTarget | null>;
  listByUserIds(userIds: string[], intention: PlayLookingFor): Promise<PlayPlayerListingTarget[]>;
}
