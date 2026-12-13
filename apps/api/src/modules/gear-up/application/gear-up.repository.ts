import type { GeographicOrigin } from "@hooma/contracts/geolocation/nearby";
import type {
  GearUpListQueryInput,
  GearUpLocationOptions,
  GearUpLocationQueryInput,
  GearUpReviewQueueItem,
  GearUpShopSuggestionInput,
  GearUpShopSuggestionResult,
  GearUpShopUpdateInput,
  ManagedGearUpShop,
  PublicGearUpShop,
} from "@hooma/contracts/gear-up";

export interface GearUpModerationDecision {
  readonly decision: "APPROVE" | "REJECT";
  readonly note?: string | null;
}

export interface GearUpRepository {
  listPublic(
    input: GearUpListQueryInput,
    origin?: GeographicOrigin,
  ): Promise<readonly PublicGearUpShop[]>;
  locationOptions(input: GearUpLocationQueryInput): Promise<GearUpLocationOptions>;
  getPublic(placeId: string): Promise<PublicGearUpShop | null>;
  suggest(userId: string, input: GearUpShopSuggestionInput): Promise<GearUpShopSuggestionResult>;
  listSubmitted(userId: string): Promise<readonly ManagedGearUpShop[]>;
  getManaged(placeId: string): Promise<ManagedGearUpShop | null>;
  updateShop(placeId: string, input: GearUpShopUpdateInput): Promise<ManagedGearUpShop | null>;
  pending(): Promise<readonly GearUpReviewQueueItem[]>;
  review(actorUserId: string, placeId: string, input: GearUpModerationDecision): Promise<boolean>;
}
