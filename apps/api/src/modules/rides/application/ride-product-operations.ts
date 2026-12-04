import type {
  OwnerRideV2Offer,
  MineRideV2Offer,
  RideV2ParticipationForPassenger,
  OwnerRideV2Request,
  PublicRideV2Offer,
  PublicRideV2Request,
  RideV2ListQuery,
  RideV2Page,
} from "@hooma/contracts/ride-products";
import {
  rideProducts,
  type RideDestinationCatalogue,
  type RideV2OfferCreate,
  type RideV2OfferFields,
  type RideV2OfferUpdate,
  type RideV2ProductReadback,
  type RideV2RequestCreate,
  type RideV2RequestFields,
  type RideV2RequestUpdate,
  type RideV2TripInput,
  type RideV2TripPatch,
  type rideDestinationCatalogueQuerySchema,
} from "@hooma/contracts/ride-products";
import type { CanonicalDestinationReader } from "../../places/application/football-venue.reader.js";
import type { z } from "zod";
import type { RideV2FieldsPatch } from "@hooma/contracts/ride-products";
import type { RideOfferStatus, RideRequestStatus } from "@hooma/contracts/rides";
import { RideError } from "../domain/ride-error.js";
import type { RideCommunityMembershipReader } from "./ride-community-membership.reader.js";
type RideProductWrites<Fields> = {
  createV2(
    userId: string,
    fields: Fields,
    trip: RideV2TripInput,
    trustedFacts: undefined,
    creation: { operationId: string; payloadHash: string },
  ): Promise<RideV2ProductReadback>;
  updateV2Product(
    rideId: string,
    userId: string,
    tripPatch: RideV2TripPatch,
    trustedFacts: undefined,
    fields: RideV2FieldsPatch<Fields>,
  ): Promise<RideV2ProductReadback | null>;
};

type RideProductRepository<Fields, Public, Owner, Mine = Owner> = RideProductWrites<Fields> & {
  listPublicV2(query: RideV2ListQuery): Promise<RideV2Page<Public>>;
  getPublicV2(id: string): Promise<Public | null>;
  listOwnerV2(userId: string, query: RideV2ListQuery): Promise<RideV2Page<Mine>>;
  getOwnerV2(id: string, userId: string): Promise<Owner | null>;
};
export type RideProductOffers = RideProductRepository<
  RideV2OfferFields,
  PublicRideV2Offer,
  OwnerRideV2Offer,
  MineRideV2Offer
> & {
  getAuthorizedHistoryV2(id: string, userId: string): Promise<PublicRideV2Offer | null>;
  updateStatusV2(
    id: string,
    userId: string,
    status: RideOfferStatus,
  ): Promise<OwnerRideV2Offer | null>;
  listParticipatingV2(
    userId: string,
    query: RideV2ListQuery,
  ): Promise<RideV2Page<RideV2ParticipationForPassenger>>;
};
export type RideProductRequests = RideProductRepository<
  RideV2RequestFields,
  PublicRideV2Request,
  OwnerRideV2Request
> & {
  updateStatusV2(
    id: string,
    userId: string,
    status: RideRequestStatus,
  ): Promise<OwnerRideV2Request | null>;
  listCommunityV2(
    userId: string,
    communityId: string,
    query: RideV2ListQuery,
  ): Promise<RideV2Page<PublicRideV2Request>>;
  getCommunityV2(
    id: string,
    userId: string,
    communityId: string,
  ): Promise<PublicRideV2Request | null>;
};

const DEFAULT_LIST_LIMIT = 20;

/** Product-specific operations under the existing Ride service, not another Ride engine. */
export class RideProductOperations {
  constructor(
    private readonly destinationCatalogue: CanonicalDestinationReader | null,
    private readonly productOffers: RideProductOffers | null,
    private readonly productRequests: RideProductRequests | null,
    private readonly communityMemberships: RideCommunityMembershipReader,
    private readonly validateAudienceCommand: (
      userId: string,
      audience: RideV2RequestFields["audience"],
    ) => Promise<void>,
    private readonly withRideOfferPresentations: (
      offer: OwnerRideV2Offer,
    ) => Promise<OwnerRideV2Offer>,
    private readonly withRidePolicy: <T>(operation: () => Promise<T>) => Promise<T>,
  ) {}

  async listDestinations(
    input: z.output<typeof rideDestinationCatalogueQuerySchema>,
  ): Promise<RideDestinationCatalogue> {
    const rules = rideProducts[input.product];
    if (rules.policyAvailability !== "VALIDATABLE" || !this.destinationCatalogue) {
      throw new RideError("RIDE_PRODUCT_UNAVAILABLE", "Ride destination catalogue is unavailable");
    }
    const limit = input.limit ?? DEFAULT_LIST_LIMIT;
    const rows = await this.destinationCatalogue.listDestinations({
      footballOnly: rules.destination === "FOOTBALL_VENUE",
      ...(input.q !== undefined ? { query: input.q } : {}),
      ...(input.cursor !== undefined ? { afterId: input.cursor } : {}),
      take: limit + 1,
    });
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? (items.at(-1)?.placeId ?? null) : null };
  }

  async createProductOffer(
    driverUserId: string,
    input: RideV2OfferCreate,
    creation: { operationId: string; payloadHash: string },
  ) {
    const repository = this.productOffers;
    if (!repository)
      throw new RideError("RIDE_PRODUCT_UNAVAILABLE", "Ride products are unavailable");
    if (new Date(input.departureAt) <= new Date()) {
      throw new RideError("RIDE_OFFER_NOT_MUTABLE", "Ride offer departure must be in the future");
    }
    const { productId, destination, matchEventId, compensationTerms, ...fields } = input;
    const trip = {
      actor: "OFFER" as const,
      productId,
      destination,
      matchEventId,
      compensationTerms,
    };
    return this.withRidePolicy(() =>
      repository.createV2(driverUserId, fields, trip, undefined, creation),
    );
  }

  async createProductRequest(
    requesterUserId: string,
    input: RideV2RequestCreate,
    creation: { operationId: string; payloadHash: string },
  ) {
    const repository = this.productRequests;
    if (!repository)
      throw new RideError("RIDE_PRODUCT_UNAVAILABLE", "Ride products are unavailable");
    if (new Date(input.expiresAt) <= new Date()) {
      throw new RideError("RIDE_REQUEST_NOT_MUTABLE", "Ride request expiry must be in the future");
    }
    const { productId, destination, matchEventId, compensationTerms, ...fields } = input;
    const trip = {
      actor: "REQUEST" as const,
      productId,
      destination,
      matchEventId,
      compensationTerms,
    };
    await this.validateAudienceCommand(requesterUserId, fields.audience);
    return this.withRidePolicy(() =>
      repository.createV2(requesterUserId, fields, trip, undefined, creation),
    );
  }

  async updateProductOffer(driverUserId: string, offerId: string, input: RideV2OfferUpdate) {
    const repository = this.productOffers;
    if (!repository)
      throw new RideError("RIDE_PRODUCT_UNAVAILABLE", "Ride products are unavailable");
    const { destination, matchEventId, compensationTerms, ...fields } = input;
    const result = await this.withRidePolicy(() =>
      repository.updateV2Product(
        offerId,
        driverUserId,
        { destination, matchEventId, compensationTerms },
        undefined,
        fields,
      ),
    );
    if (!result)
      throw new RideError("RIDE_OFFER_NOT_MUTABLE", "Ride offer is unavailable or not editable");
    return result;
  }

  async updateProductRequest(
    requesterUserId: string,
    requestId: string,
    input: RideV2RequestUpdate,
  ) {
    const repository = this.productRequests;
    if (!repository)
      throw new RideError("RIDE_PRODUCT_UNAVAILABLE", "Ride products are unavailable");
    const { destination, matchEventId, compensationTerms, ...fields } = input;
    if (fields.audience) await this.validateAudienceCommand(requesterUserId, fields.audience);
    const result = await this.withRidePolicy(() =>
      repository.updateV2Product(
        requestId,
        requesterUserId,
        { destination, matchEventId, compensationTerms },
        undefined,
        fields,
      ),
    );
    if (!result)
      throw new RideError(
        "RIDE_REQUEST_NOT_MUTABLE",
        "Ride request is unavailable or not editable",
      );
    return result;
  }

  listPublicProductOffers(query: RideV2ListQuery) {
    return this.requireProductRepository(this.productOffers).listPublicV2(query);
  }

  listPublicProductRequests(query: RideV2ListQuery) {
    return this.requireProductRepository(this.productRequests).listPublicV2(query);
  }

  async getPublicProductOffer(id: string) {
    const item = await this.requireProductRepository(this.productOffers).getPublicV2(id);
    if (!item) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    return item;
  }

  async getPublicProductRequest(id: string) {
    const item = await this.requireProductRepository(this.productRequests).getPublicV2(id);
    if (!item) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    return item;
  }

  async getOwnerProductOffer(userId: string, id: string) {
    const item = await this.requireProductRepository(this.productOffers).getOwnerV2(id, userId);
    if (!item)
      throw new RideError("RIDE_OFFER_MANAGE_FORBIDDEN", "Ride offer owner access required");
    return this.withRideOfferPresentations(item);
  }

  async getOwnerProductRequest(userId: string, id: string) {
    const item = await this.requireProductRepository(this.productRequests).getOwnerV2(id, userId);
    if (!item)
      throw new RideError("RIDE_REQUEST_MANAGE_FORBIDDEN", "Ride request owner access required");
    return item;
  }

  listOwnerProductOffers(userId: string, query: RideV2ListQuery) {
    return this.requireProductRepository(this.productOffers).listOwnerV2(userId, query);
  }

  async getProductOfferHistory(userId: string, id: string) {
    const item = await this.requireProductRepository(this.productOffers).getAuthorizedHistoryV2(
      id,
      userId,
    );
    if (!item) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    return item;
  }

  listOwnerProductRequests(userId: string, query: RideV2ListQuery) {
    return this.requireProductRepository(this.productRequests).listOwnerV2(userId, query);
  }

  listParticipatingProductOffers(userId: string, query: RideV2ListQuery) {
    return this.requireProductRepository(this.productOffers).listParticipatingV2(userId, query);
  }

  async listCommunityProductRequests(userId: string, communityId: string, query: RideV2ListQuery) {
    if (!(await this.communityMemberships.isActiveMemberOfCommunity(userId, communityId))) {
      throw new RideError(
        "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN",
        "Community Ride requests are visible only to active HOOMA members",
      );
    }
    return this.requireProductRepository(this.productRequests).listCommunityV2(
      userId,
      communityId,
      query,
    );
  }

  async getCommunityProductRequest(userId: string, communityId: string, id: string) {
    const item = await this.requireProductRepository(this.productRequests).getCommunityV2(
      id,
      userId,
      communityId,
    );
    if (!item) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    return item;
  }

  async setProductOfferStatus(
    userId: string,
    id: string,
    status: "CANCELLED" | "DEPARTED" | "COMPLETED",
  ) {
    const repository = this.requireProductRepository(this.productOffers);
    const updated = await this.withRidePolicy(() => repository.updateStatusV2(id, userId, status));
    if (!updated)
      throw new RideError(
        "RIDE_OFFER_STATUS_NOT_CHANGED",
        "Ride offer status could not be changed",
      );
    return this.withRideOfferPresentations(updated);
  }

  async cancelProductRequest(userId: string, id: string) {
    const repository = this.requireProductRepository(this.productRequests);
    const updated = await this.withRidePolicy(() =>
      repository.updateStatusV2(id, userId, "CANCELLED"),
    );
    if (!updated)
      throw new RideError(
        "RIDE_REQUEST_STATUS_NOT_CHANGED",
        "Ride request status could not be changed",
      );
    return updated;
  }

  private requireProductRepository<T>(repository: T | null): T {
    if (!repository)
      throw new RideError("RIDE_PRODUCT_UNAVAILABLE", "Ride products are unavailable");
    return repository;
  }
}
