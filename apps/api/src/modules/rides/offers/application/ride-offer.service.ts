import type {
  RideCommunityTargets,
  RideOfferCreateInput,
  RideOfferForOwner,
  RideOfferStatus,
  RideOfferUpdateInput,
} from "@hooma/contracts/rides";
import type { UserPresentationReader } from "../../../identity/application/user-presentation.reader.js";
import { RideError } from "../../shared/domain/ride-error.js";
import type { RideCommunityMembershipReader } from "../../shared/application/ride-community-membership.reader.js";
import {
  createRideOnce,
  splitRideCreation,
  type RideCreation,
} from "../../shared/application/ride-create-once.js";
import type { RideJourneyValidator } from "../../shared/application/ride-journey.validator.js";
import { type ResolvedRidePickup } from "../../shared/application/ride-journey.validator.js";
import { normalizeLimit } from "../../shared/application/ride-list-limit.js";
import { requireRideOfferOwner } from "./ride-offer-owner.js";
import type {
  RideOfferCreateRecord,
  RideOfferForOwnerRecord,
  RideOfferListInput,
  RideOfferRepository,
  RideOfferUpdateRecord,
} from "./ride-offer.repository.js";
import { withRidePolicy } from "../../shared/application/ride-with-policy.js";

export type PublicRideOfferListInput = Omit<RideOfferListInput, "limit"> & {
  readonly limit?: number;
};

function pickupWriteFields(pickup: ResolvedRidePickup) {
  return {
    originLocation: pickup.location,
    originPlaceId: pickup.placeId,
    originEventId: pickup.eventId,
  };
}

function normalizeOfferListInput(input: PublicRideOfferListInput): RideOfferListInput {
  return { ...input, limit: normalizeLimit(input.limit) };
}

/** Ride Offers: the driver lifecycle, owner-authorized reads and public Offer reads. */
export class RideOfferService {
  constructor(
    private readonly offers: RideOfferRepository,
    private readonly journey: RideJourneyValidator,
    private readonly userPresentations: UserPresentationReader,
    private readonly communityMemberships: RideCommunityMembershipReader,
  ) {}

  listPublicOffers(input: PublicRideOfferListInput = {}) {
    return this.offers.listPublic(normalizeOfferListInput(input));
  }

  async getPublicOffer(rideOfferId: string) {
    const offer = await this.offers.getPublic(rideOfferId);
    if (!offer) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    return offer;
  }

  async getAuthorizedOfferHistory(viewerUserId: string, rideOfferId: string) {
    const offer = await this.offers.getAuthorizedHistory(rideOfferId, viewerUserId);
    if (!offer) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    return offer;
  }

  /** The Offer's stops with their points, for the driver and an accepted passenger only. */
  async getOfferStops(viewerUserId: string, rideOfferId: string) {
    const stops = await this.offers.listStopsForViewer(rideOfferId, viewerUserId);
    if (!stops) {
      throw new RideError(
        "RIDE_STOPS_FORBIDDEN",
        "Stop locations are visible only to the driver and accepted passengers",
      );
    }
    return { items: stops };
  }

  async getOfferCommunityTargets(userId: string, offerId: string) {
    const [targets, hoomas, athletes] = await Promise.all([
      this.offers.getCommunityTargets(userId, offerId),
      this.communityMemberships.listActiveMembershipCommunities(userId),
      this.communityMemberships.listActiveMembershipAthletes?.(userId) ?? [],
    ]);
    return { ...targets, communities: [...hoomas, ...athletes] };
  }

  async setOfferCommunityTargets(userId: string, offerId: string, targets: RideCommunityTargets) {
    return this.offers.setCommunityTargets(userId, offerId, targets);
  }

  async getMyOffer(driverUserId: string, rideOfferId: string) {
    return this.withRideOfferPresentations(
      await requireRideOfferOwner(this.offers, driverUserId, rideOfferId),
    );
  }

  async getPrivateOfferOrigin(viewerUserId: string, rideOfferId: string) {
    const location = await this.offers.getPrivateOriginForViewer(rideOfferId, viewerUserId);
    if (!location)
      throw new RideError("RIDE_PRIVATE_LOCATION_FORBIDDEN", "Private Ride origin is unavailable");
    return location;
  }

  async createOffer(driverUserId: string, input: RideOfferCreateInput) {
    const { details, creation } = splitRideCreation(input);
    const offer = await createRideOnce(
      creation,
      (key) => this.offers.findCreated(driverUserId, key),
      () => this.publishOffer(driverUserId, details, creation),
    );
    return this.withRideOfferPresentations(offer);
  }

  private async publishOffer(
    driverUserId: string,
    input: Omit<RideOfferCreateInput, "idempotencyKey">,
    creation: RideCreation | null,
  ) {
    const destination = await this.journey.validateDestination(input.destination);
    const pickup = await this.journey.resolvePickup(input.originLocation);
    await this.journey.assertJourney({
      context: input.context ?? "MATCHDAY",
      matchDayLeg: input.matchDayLeg ?? null,
      endpointPolicy: null,
      destination: input.destination,
      destinationEventType: destination.eventType,
      pickup,
    });
    return withRidePolicy(() =>
      this.offers.create(driverUserId, {
        ...input,
        ...pickupWriteFields(pickup),
        creation,
      } satisfies RideOfferCreateRecord),
    );
  }

  async updateOffer(driverUserId: string, rideOfferId: string, input: RideOfferUpdateInput) {
    await requireRideOfferOwner(this.offers, driverUserId, rideOfferId);
    const state = await this.offers.getJourneyState(rideOfferId, driverUserId);
    if (!state) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    const { originLocation, ...fields } = input;
    const pickup = await this.journey.checkJourneyUpdate(state, {
      context: input.context,
      destination: input.destination,
      pickup: originLocation,
    });
    const pickupWrite = originLocation !== undefined && pickup ? pickupWriteFields(pickup) : {};

    return withRidePolicy(async () => {
      const updated = await this.offers.update(rideOfferId, driverUserId, {
        ...fields,
        ...pickupWrite,
      } satisfies RideOfferUpdateRecord);
      if (!updated) {
        throw new RideError(
          "RIDE_OFFER_NOT_MUTABLE",
          "Ride offer cannot be changed in its current state",
        );
      }
      return this.withRideOfferPresentations(updated);
    });
  }

  cancelOffer(driverUserId: string, rideOfferId: string) {
    return this.setOfferStatus(driverUserId, rideOfferId, "CANCELLED");
  }

  departOffer(driverUserId: string, rideOfferId: string) {
    return this.setOfferStatus(driverUserId, rideOfferId, "DEPARTED");
  }

  /** Ends the ride. `early` records an explicit early termination; it is never inferred from unboarded seats. */
  completeOffer(driverUserId: string, rideOfferId: string, early = false) {
    return this.setOfferStatus(driverUserId, rideOfferId, "COMPLETED", { endedEarly: early });
  }

  private async setOfferStatus(
    driverUserId: string,
    rideOfferId: string,
    status: RideOfferStatus,
    options: { readonly endedEarly?: boolean } = {},
  ) {
    await requireRideOfferOwner(this.offers, driverUserId, rideOfferId);

    return withRidePolicy(async () => {
      const updated = await this.offers.updateStatus(rideOfferId, driverUserId, status, options);
      if (!updated) {
        throw new RideError(
          "RIDE_OFFER_STATUS_NOT_CHANGED",
          "Ride offer status could not be changed",
        );
      }
      return this.withRideOfferPresentations(updated);
    });
  }

  private async withRideOfferPresentations(
    offer: RideOfferForOwnerRecord,
  ): Promise<RideOfferForOwner> {
    const presentations = await this.userPresentations.findByUserIds(
      offer.participations.map((participation) => participation.passengerUserId),
    );
    const presentationByUserId = new Map(
      presentations.map((presentation) => [
        presentation.userId,
        {
          displayName: presentation.displayName,
          username: presentation.username,
          photoUrl: presentation.photoUrl,
        },
      ]),
    );
    return {
      ...offer,
      participations: offer.participations.map((participation) => ({
        ...participation,
        passenger: presentationByUserId.get(participation.passengerUserId) ?? null,
      })),
    };
  }
}
