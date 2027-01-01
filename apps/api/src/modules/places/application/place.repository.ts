import type { GeographicNearbyQuery } from "@hooma/contracts/geolocation/nearby";
import type {
  ManagedPlaceSummary,
  MyPlacesPageResult,
  PlaceOwnershipClaimInput,
  PlaceOwnershipReviewQueueItem,
  PlaceReviewQueueItem,
  PlaceSuggestionInput,
  PlaceSuggestionResult,
  PlaceUpdateInput,
  PlaceVenueLocation,
  PlaceVenueLocationUpdateInput,
  PublicPlaceImage,
  PublicPlaceSummary,
} from "@hooma/contracts/places";

export interface PlaceImageRecord extends PublicPlaceImage {
  readonly objectKey: string | null;
}

export interface PlaceModerationDecision {
  readonly decision: "APPROVE" | "REJECT";
  readonly note?: string | null;
}

export interface PlaceRepository {
  listHomePlaces(limit: number): Promise<readonly { place: PublicPlaceSummary; listedAt: Date }[]>;
  listPublic(nearby?: GeographicNearbyQuery): Promise<readonly PublicPlaceSummary[]>;
  listMine(userId: string, after?: string): Promise<MyPlacesPageResult>;
  suggest(userId: string, input: PlaceSuggestionInput): Promise<PlaceSuggestionResult>;
  getApproved(placeId: string): Promise<PublicPlaceSummary | null>;
  getManaged(placeId: string): Promise<ManagedPlaceSummary | null>;
  canManage(placeId: string, userId: string): Promise<boolean>;
  canEditPitchListing(placeId: string, userId: string): Promise<boolean>;
  update(placeId: string, input: PlaceUpdateInput): Promise<ManagedPlaceSummary>;
  updatePitchListing(
    placeId: string,
    userId: string,
    input: PlaceUpdateInput,
  ): Promise<ManagedPlaceSummary | null>;
  updateVenueLocation(
    userId: string,
    placeId: string,
    input: PlaceVenueLocationUpdateInput,
  ): Promise<PlaceVenueLocation | null>;
  archive(placeId: string): Promise<void>;
  hasVerifiedOwnership(placeId: string, userId: string): Promise<boolean>;
  ownerMediaImageLimit(placeId: string, userId: string): Promise<number | null>;
  canContributePendingPitchMedia(placeId: string, userId: string): Promise<boolean>;
  getImage(placeId: string, imageId: string): Promise<PlaceImageRecord | null>;
  addImage(
    placeId: string,
    imageId: string,
    imageUrl: string,
    maxImages: number,
  ): Promise<PublicPlaceImage>;
  prepareImageUpload(placeId: string, imageId: string, objectKey: string): Promise<void>;
  addPreparedImage(
    placeId: string,
    imageId: string,
    objectKey: string,
    maxImages: number,
    pendingPitchContributorId?: string,
  ): Promise<PublicPlaceImage>;
  replaceImage(
    placeId: string,
    previousImageId: string,
    nextImageId: string,
    nextImageUrl: string,
    nextObjectKey: string | null,
    prepared: boolean,
  ): Promise<PublicPlaceImage>;
  deleteImage(placeId: string, imageId: string): Promise<PublicPlaceImage | null>;
  reorderImages(
    placeId: string,
    imageIds: readonly string[],
    pendingPitchContributorId?: string,
  ): Promise<readonly PublicPlaceImage[]>;
  claimOwnership(
    userId: string,
    placeId: string,
    input: PlaceOwnershipClaimInput,
  ): Promise<{ id: string; status: string }>;
  pendingPlaces(): Promise<readonly PlaceReviewQueueItem[]>;
  pendingOwnershipClaims(): Promise<readonly PlaceOwnershipReviewQueueItem[]>;
  reviewPlace(
    actorUserId: string,
    placeId: string,
    input: PlaceModerationDecision,
  ): Promise<boolean>;
  reviewOwnershipClaim(
    actorUserId: string,
    claimId: string,
    input: PlaceModerationDecision,
  ): Promise<boolean>;
}
