import type { RideCommunityKind, RideCommunityTargets } from "@hooma/contracts/rides";
import { LocationProviderError } from "../../geolocation/application/location-provider-error.js";
import type { LocationProvider } from "../../geolocation/application/location-provider.js";
import {
  inspectMedia,
  MediaProcessingError,
  PHOTO_STANDARD,
  type MediaInputContentType,
} from "@hooma/media-processing";
import type { ObjectStorage, StoredObject } from "@hooma/storage";
import { randomUUID } from "node:crypto";
import { rideMineQuerySchema } from "@hooma/contracts/rides";
import type {
  PublicRideOffer,
  PublicRideMapLocation,
  PublicRideRequest,
  RideContext,
  RideEndpointPolicy,
  RideMatchDayLeg,
  RideMeetingPointInput,
  RideMine,
  RideMineListQuery,
  RideMineQuery,
  RideOfferCreateInput,
  RideOfferForOwner,
  RideOfferStatus,
  RideOfferUpdateInput,
  RideParticipationRequestInput,
  RideParticipationStatus,
  RidePickupInput,
  RidePrivateLocation,
  RideRequestCreateInput,
  RideRequestStatus,
  RideRequestUpdateInput,
} from "@hooma/contracts/rides";
import type { UserPresentationReader } from "../../identity/application/user-presentation.reader.js";
import type { RideCommunityMembershipReader } from "./ride-community-membership.reader.js";
import { RideError } from "../domain/ride-error.js";
import { RidePolicyError } from "../domain/ride-policy.js";
import { isDriverSelectionRequest } from "../domain/ride-request-response-policy.js";
import type {
  RideMeetingPointRepository,
  RideOfferCreateRecord,
  RideOfferListInput,
  RideOfferForOwnerRecord,
  RideOfferRepository,
  RideOfferUpdateRecord,
  RideParticipationRepository,
} from "./ride-offer.repository.js";
import type {
  RideDestinationEventReference,
  RideDestinationMapLocationReader,
  RideEventReferenceReader,
  RidePitchEligibilityReader,
  RidePlaceReferenceReader,
} from "./ride-reference.readers.js";
import type {
  RideVehiclePhotoMetadata,
  RideVehiclePhotoRepository,
} from "./ride-vehicle-photo.repository.js";
import type {
  RideRequestCreateRecord,
  RideRequestListInput,
  RideRequestRepository,
  RideRequestUpdateRecord,
} from "./ride-request.repository.js";
import { renderRideMapPreviewSvgImage, type RideMapPreviewImage } from "./ride-map-preview.js";

type PublicRideOfferListInput = Omit<RideOfferListInput, "limit"> & { readonly limit?: number };
type PublicRideRequestListInput = Omit<RideRequestListInput, "limit"> & { readonly limit?: number };
export interface RideVehiclePhotoUploadInput {
  readonly contentType: string;
  readonly body: Uint8Array;
}

const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 100;
const RIDE_VEHICLE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const RIDE_VEHICLE_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

type RideEventType = RideDestinationEventReference["type"];

/** A pickup or origin after server-side resolution. Only the location and provenance are stored. */
interface ResolvedRidePickup {
  readonly kind: "NONE" | "MANUAL" | "PLACE" | "EVENT";
  readonly location: RidePrivateLocation | null;
  readonly placeId: string | null;
  readonly eventId: string | null;
  readonly eventType: RideEventType | null;
}

function canonicalPickupLocation(place: {
  readonly name: string;
  readonly address: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
}): RidePrivateLocation | null {
  if (place.latitude === null || place.longitude === null) return null;
  return {
    label: [place.name, place.address].filter(Boolean).join(", ").slice(0, 240),
    latitude: place.latitude,
    longitude: place.longitude,
  };
}

function pickupWriteFields(pickup: ResolvedRidePickup) {
  return {
    originLocation: pickup.location,
    originPlaceId: pickup.placeId,
    originEventId: pickup.eventId,
  };
}

function requestPickupWriteFields(pickup: ResolvedRidePickup) {
  return {
    pickupLocation: pickup.location,
    pickupPlaceId: pickup.placeId,
    pickupEventId: pickup.eventId,
  };
}

/** The identity a stored ride carries: its Match Day direction and/or its endpoint policy. */
type RideJourneyIdentity = {
  readonly context: RideContext;
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly endpointPolicy?: RideEndpointPolicy | null | undefined;
  readonly destination: RideOfferCreateInput["destination"];
  readonly pickup: RidePickupInput | null;
};

/** Checks the restricted endpoint of a HOOMA Places or Pick Me Up journey. References are already resolved. */
function assertEndpointPolicy(
  policy: RideEndpointPolicy,
  destination: RideOfferCreateInput["destination"],
  pickup: ResolvedRidePickup,
): void {
  if (policy === "HOOMA_PLACE_DESTINATION") {
    if (destination.type === "CUSTOM") {
      throw new RideError(
        "RIDE_HOOMA_PLACE_DESTINATION_NOT_ELIGIBLE",
        "A Ride To HOOMA Places destination must be an approved HOOMA place or a published Event",
      );
    }
    return;
  }
  if (policy === "HOOMA_PLACE_PICKUP") {
    if ((pickup.kind === "PLACE" && pickup.placeId !== null) || pickup.kind === "EVENT") return;
    throw new RideError(
      "RIDE_HOOMA_PLACE_PICKUP_NOT_ELIGIBLE",
      "A Pick Up From HOOMA Places pickup must be an approved HOOMA place or a published Event",
    );
  }
  // CURRENT_LOCATION_PICKUP: a private device point. The server cannot prove GPS provenance from
  // coordinates, so this enforces the policy's shape only; the device flow is client policy.
  if (pickup.kind !== "MANUAL" || !pickup.location) {
    throw new RideError(
      "RIDE_CURRENT_LOCATION_PICKUP_REQUIRED",
      "A Pick Me Up pickup must be the requester's current location with map coordinates",
    );
  }
}

function matchDayDestinationError(): RideError {
  return new RideError(
    "RIDE_MATCH_DAY_DESTINATION_NOT_ELIGIBLE",
    "To The Game destination must be a published Watch football Event, a HOOMA pitch, or a stadium with confirmed coordinates",
  );
}

function matchDayPickupError(): RideError {
  return new RideError(
    "RIDE_MATCH_DAY_PICKUP_NOT_ELIGIBLE",
    "Off The Game pickup must be a HOOMA pitch, a published Watch football Event, or a stadium with confirmed coordinates",
  );
}

export class RideService {
  constructor(
    private readonly offers: RideOfferRepository,
    private readonly requests: RideRequestRepository,
    private readonly participations: RideParticipationRepository,
    private readonly meetingPoints: RideMeetingPointRepository,
    private readonly events: RideEventReferenceReader,
    private readonly places: RidePlaceReferenceReader,
    private readonly communityMemberships: RideCommunityMembershipReader,
    private readonly userPresentations: UserPresentationReader,
    private readonly vehiclePhotos: RideVehiclePhotoRepository,
    private readonly storage: ObjectStorage | null,
    private readonly pitches: RidePitchEligibilityReader,
    private readonly locationProvider: LocationProvider | null = null,
    private readonly mapLocationReader: RideDestinationMapLocationReader | null = null,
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

  async getMyOffer(driverUserId: string, rideOfferId: string) {
    return this.withRideOfferPresentations(await this.requireOfferOwner(driverUserId, rideOfferId));
  }

  async getPrivateOfferOrigin(viewerUserId: string, rideOfferId: string) {
    const location = await this.offers.getPrivateOriginForViewer(rideOfferId, viewerUserId);
    if (!location)
      throw new RideError("RIDE_PRIVATE_LOCATION_FORBIDDEN", "Private Ride origin is unavailable");
    return location;
  }

  async createOffer(driverUserId: string, input: RideOfferCreateInput) {
    const destination = await this.validateDestination(input.destination);
    const pickup = await this.resolvePickup(input.originLocation);
    await this.assertJourney({
      context: input.context ?? "MATCHDAY",
      matchDayLeg: input.matchDayLeg ?? null,
      endpointPolicy: null,
      destination: input.destination,
      destinationEventType: destination.eventType,
      pickup,
    });
    const offer = await this.withRidePolicy(() =>
      this.offers.create(driverUserId, {
        ...input,
        ...pickupWriteFields(pickup),
      } satisfies RideOfferCreateRecord),
    );
    return this.withRideOfferPresentations(offer);
  }

  async updateOffer(driverUserId: string, rideOfferId: string, input: RideOfferUpdateInput) {
    await this.requireOfferOwner(driverUserId, rideOfferId);
    const state = await this.offers.getJourneyState(rideOfferId, driverUserId);
    if (!state) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    const { originLocation, ...fields } = input;
    const pickup = await this.checkJourneyUpdate(state, {
      context: input.context,
      destination: input.destination,
      pickup: originLocation,
    });
    const pickupWrite = originLocation !== undefined && pickup ? pickupWriteFields(pickup) : {};

    return this.withRidePolicy(async () => {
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

  listPublicRequests(input: PublicRideRequestListInput = {}) {
    return this.requests.listPublic(normalizeRequestListInput(input));
  }

  async getPublicRequest(rideRequestId: string) {
    const request = await this.requests.getPublic(rideRequestId);
    if (!request) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    return request;
  }

  async getCommunityRequest(
    viewerUserId: string,
    communityId: string,
    rideRequestId: string,
    kind?: RideCommunityKind,
  ) {
    if (kind === "ATHLETES")
      await this.requireCommunityRequestMembership(viewerUserId, communityId, kind);
    const request = await this.requests.getForCommunity({
      viewerUserId,
      communityId,
      rideRequestId,
      ...(kind ? { kind } : {}),
    });
    if (!request) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    return request;
  }

  async getPublicOfferMapPreview(rideOfferId: string): Promise<RideMapPreviewImage> {
    const mapData = this.mapLocationReader
      ? await this.mapLocationReader.resolvePublicRideDestinationMapLocation(rideOfferId)
      : null;
    if (this.mapLocationReader && !mapData)
      throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    const offer = mapData ? null : await this.getPublicOffer(rideOfferId);
    const title =
      mapData?.destinationLabel ??
      (mapData ? "Destination unavailable" : destinationLabelForPreview(offer!.destination));
    const location = mapData?.location ?? null;
    return renderRideMapPreviewSvgImage({
      badge: "SCHEMATIC PREVIEW",
      title,
      subtitle: `${mapData?.originAreaLabel ?? offer!.originAreaLabel} → ${title}`,
      callout: title,
      privacyNote: location
        ? "Schematic preview using the confirmed public destination coordinates."
        : "Map unavailable; schematic preview is not a geographic map.",
      coordinates: location ? { latitude: location.latitude, longitude: location.longitude } : null,
    });
  }

  async getPublicOfferMapLocation(rideOfferId: string): Promise<PublicRideMapLocation | null> {
    if (!this.mapLocationReader) {
      await this.getPublicOffer(rideOfferId);
      return null;
    }
    const result =
      await this.mapLocationReader.resolvePublicRideDestinationMapLocation(rideOfferId);
    if (!result) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    return result.location;
  }

  async getMeetingPointMapPreview(
    viewerUserId: string,
    participationId: string,
  ): Promise<RideMapPreviewImage> {
    const meetingPoint = await this.getMeetingPoint(viewerUserId, participationId);
    const coordinates =
      meetingPoint.latitude !== null && meetingPoint.longitude !== null
        ? { latitude: meetingPoint.latitude, longitude: meetingPoint.longitude }
        : null;
    return renderRideMapPreviewSvgImage({
      badge: "PRIVATE EXACT PREVIEW",
      title: meetingPoint.label,
      subtitle: "Visible only to the driver and accepted passenger",
      callout: meetingPoint.label,
      privacyNote:
        meetingPoint.latitude !== null && meetingPoint.longitude !== null
          ? "Schematic preview only; coordinates are available through the authorized Ride view."
          : "Coordinates are unavailable; exact meeting point label only.",
      coordinates,
    });
  }

  async searchRideLocations(query: string, languages: readonly string[] = []) {
    if (!this.locationProvider) {
      throw new RideError(
        "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
        "Ride location search is not configured",
      );
    }
    try {
      return await this.locationProvider.searchLocations(query, { languages });
    } catch (error) {
      if (error instanceof LocationProviderError)
        console.warn("Ride location provider failure", error.diagnostic);
      throw new RideError(
        "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
        "Ride location search is temporarily unavailable",
      );
    }
  }

  async reverseRideLocation(
    latitude: number,
    longitude: number,
    languages: readonly string[] = [],
  ) {
    if (!this.locationProvider) {
      throw new RideError(
        "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
        "Ride location search is not configured",
      );
    }
    try {
      // A reverse lookup carries a private pickup coordinate; never let the provider cache it
      // (the cache key is the exact coordinate). The shared Maps route makes the same choice.
      return await this.locationProvider.reverseLocation(
        { latitude, longitude },
        { languages, bypassCache: true },
      );
    } catch (error) {
      if (error instanceof LocationProviderError)
        console.warn("Ride location provider failure", error.diagnostic);
      throw new RideError(
        "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
        "Ride address lookup is temporarily unavailable",
      );
    }
  }

  async getMyRequest(requesterUserId: string, rideRequestId: string) {
    return this.requireRequestOwner(requesterUserId, rideRequestId);
  }

  async createRequest(requesterUserId: string, input: RideRequestCreateInput) {
    if (new Date(input.expiresAt) <= new Date()) {
      throw new RideError("RIDE_REQUEST_NOT_MUTABLE", "Ride request expiry must be in the future");
    }
    const destination = await this.validateDestination(input.destination);
    const pickup = await this.resolvePickup(input.pickupLocation);
    await this.assertJourney({
      context: input.context ?? "MATCHDAY",
      matchDayLeg: input.matchDayLeg ?? null,
      endpointPolicy: input.endpointPolicy ?? null,
      destination: input.destination,
      destinationEventType: destination.eventType,
      pickup,
    });
    await this.validateAudienceCommand(requesterUserId, input.audience);
    return this.withRidePolicy(() =>
      this.requests.create(requesterUserId, {
        ...input,
        ...requestPickupWriteFields(pickup),
      } satisfies RideRequestCreateRecord),
    );
  }

  async updateRequest(
    requesterUserId: string,
    rideRequestId: string,
    input: RideRequestUpdateInput,
  ) {
    await this.requireRequestOwner(requesterUserId, rideRequestId);
    const state = await this.requests.getJourneyState(rideRequestId, requesterUserId);
    if (!state) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    if (input.audience) await this.validateAudienceCommand(requesterUserId, input.audience);
    const { pickupLocation, ...fields } = input;
    const pickup = await this.checkJourneyUpdate(state, {
      context: input.context,
      destination: input.destination,
      pickup: pickupLocation,
    });
    const pickupWrite =
      pickupLocation !== undefined && pickup ? requestPickupWriteFields(pickup) : {};

    return this.withRidePolicy(async () => {
      const updated = await this.requests.update(rideRequestId, requesterUserId, {
        ...fields,
        ...pickupWrite,
      } satisfies RideRequestUpdateRecord);
      if (!updated) {
        throw new RideError(
          "RIDE_REQUEST_NOT_MUTABLE",
          "Ride request cannot be changed in its current state",
        );
      }
      return updated;
    });
  }

  cancelRequest(requesterUserId: string, rideRequestId: string) {
    return this.setRequestStatus(requesterUserId, rideRequestId, "CANCELLED");
  }

  async matchRequest(requesterUserId: string, rideRequestId: string) {
    const request = await this.requireRequestOwner(requesterUserId, rideRequestId);
    // Match Day, HOOMA Places and Pick Me Up Requests are matched by selecting a responding driver.
    if (isDriverSelectionRequest(request)) {
      throw new RideError(
        "RIDE_REQUEST_DRIVER_SELECTION_REQUIRED",
        "This Ride request is matched by selecting a responding driver",
      );
    }
    return this.setRequestStatus(requesterUserId, rideRequestId, "MATCHED");
  }

  expireRequest(requesterUserId: string, rideRequestId: string) {
    return this.setRequestStatus(requesterUserId, rideRequestId, "EXPIRED");
  }

  completeRequest(requesterUserId: string, rideRequestId: string) {
    return this.setRequestStatus(requesterUserId, rideRequestId, "COMPLETED");
  }

  async requestParticipation(
    passengerUserId: string,
    rideOfferId: string,
    input: RideParticipationRequestInput,
  ) {
    return this.withRidePolicy(async () => {
      const participation = await this.participations.requestParticipation(
        rideOfferId,
        passengerUserId,
        input,
      );
      if (!participation) {
        // REJECTED is terminal and final, so reading it after the refusal cannot race a state change.
        const previous = await this.participations.getForPassenger(rideOfferId, passengerUserId);
        if (previous?.status === "REJECTED") {
          throw new RideError(
            "RIDE_PARTICIPATION_REJECTED",
            "The driver declined this request; it cannot be requested again for this Ride",
          );
        }
        throw new RideError(
          "RIDE_PARTICIPATION_NOT_AVAILABLE",
          "Ride offer is not open for participation",
        );
      }
      return participation;
    });
  }

  async getMyParticipation(passengerUserId: string, rideOfferId: string) {
    const participation = await this.participations.getForPassenger(rideOfferId, passengerUserId);
    if (!participation) {
      throw new RideError("RIDE_PARTICIPATION_NOT_FOUND", "Ride participation not found");
    }
    return participation;
  }

  acceptParticipation(driverUserId: string, rideOfferId: string, participationId: string) {
    return this.driverSetParticipationStatus(
      driverUserId,
      rideOfferId,
      participationId,
      "ACCEPTED",
    );
  }

  rejectParticipation(driverUserId: string, rideOfferId: string, participationId: string) {
    return this.driverSetParticipationStatus(
      driverUserId,
      rideOfferId,
      participationId,
      "REJECTED",
    );
  }

  /** A boarded passenger ends their own journey; it affects only that participation. */
  async completeJourney(passengerUserId: string, rideOfferId: string, participationId: string) {
    return this.withRidePolicy(async () => {
      const participation = await this.participations.updateParticipationStatus({
        rideOfferId,
        participationId,
        actorUserId: passengerUserId,
        status: "COMPLETED",
      });
      if (!participation) {
        throw new RideError(
          "RIDE_JOURNEY_NOT_AVAILABLE",
          "Only a boarded passenger can end their journey on a ride that has departed",
        );
      }
      return participation;
    });
  }

  async cancelParticipation(actorUserId: string, rideOfferId: string, participationId: string) {
    return this.withRidePolicy(async () => {
      const participation = await this.participations.updateParticipationStatus({
        rideOfferId,
        participationId,
        actorUserId,
        status: "CANCELLED",
      });
      if (!participation) {
        throw new RideError(
          "RIDE_PARTICIPATION_CANCEL_FORBIDDEN",
          "This participation cannot be cancelled now",
        );
      }
      return participation;
    });
  }

  confirmPickup(actorUserId: string, rideOfferId: string, participationId: string) {
    return this.setPickupConfirmation(actorUserId, rideOfferId, participationId, true);
  }

  clearPickupConfirmation(actorUserId: string, rideOfferId: string, participationId: string) {
    return this.setPickupConfirmation(actorUserId, rideOfferId, participationId, false);
  }

  private async setPickupConfirmation(
    actorUserId: string,
    rideOfferId: string,
    participationId: string,
    confirmed: boolean,
  ) {
    const participation = await this.participations.setPickupConfirmation({
      rideOfferId,
      participationId,
      actorUserId,
      confirmed,
    });
    if (!participation) {
      throw new RideError(
        "RIDE_PICKUP_NOT_AVAILABLE",
        "Pickup can be confirmed only by the driver or passenger of a live accepted seat",
      );
    }
    return participation;
  }

  async upsertMeetingPoint(
    driverUserId: string,
    rideOfferId: string,
    participationId: string,
    meetingPoint: RideMeetingPointInput,
  ) {
    await this.requireOfferOwner(driverUserId, rideOfferId);

    const saved = await this.meetingPoints.upsertForParticipation({
      rideOfferId,
      participationId,
      driverUserId,
      meetingPoint,
    });
    if (!saved) {
      throw new RideError(
        "RIDE_MEETING_POINT_NOT_AVAILABLE",
        "Meeting point requires an accepted participation",
      );
    }
    return saved;
  }

  async getMeetingPoint(viewerUserId: string, participationId: string) {
    const meetingPoint = await this.meetingPoints.getForAuthorizedViewer({
      participationId,
      viewerUserId,
    });
    if (!meetingPoint) {
      throw new RideError(
        "RIDE_MEETING_POINT_FORBIDDEN",
        "Ride meeting point is visible only to the driver and accepted passenger",
      );
    }
    return meetingPoint;
  }

  async requireParticipationWhistle(viewerUserId: string, participationId: string): Promise<void> {
    const allowed = await this.meetingPoints.canUseParticipationCoordination({
      participationId,
      viewerUserId,
    });
    if (!allowed) {
      throw new RideError(
        "RIDE_PARTICIPATION_WHISTLE_FORBIDDEN",
        "Ride Whistle is open only to the driver and the accepted passenger",
      );
    }
  }

  async getMyRides(actorUserId: string, input: RideMineQuery = {}): Promise<RideMine> {
    const query = normalizeMineQuery(input);
    const [offers, requests, participations] = await Promise.all([
      this.offers.listForDriver(actorUserId, query),
      this.requests.listForRequester(actorUserId, query),
      this.participations.listForPassenger(actorUserId, query),
    ]);

    return {
      offers,
      requests,
      participations,
    };
  }

  async listCommunityRequests(
    viewerUserId: string,
    communityId: string,
    input: PublicRideRequestListInput = {},
  ) {
    await this.requireCommunityRequestMembership(viewerUserId, communityId);
    return this.requests.listForCommunity({
      communityId,
      viewerUserId,
      limit: normalizeLimit(input.limit),
      ...(input.cursor ? { cursor: input.cursor } : {}),
    });
  }

  async listCommunityBoardRequests(
    viewerUserId: string,
    communityId: string,
    limit: number,
    kind?: RideCommunityKind,
  ) {
    await this.requireCommunityRequestMembership(viewerUserId, communityId, kind);
    const size = normalizeLimit(limit);
    const [requests, offers] = await Promise.all([
      this.requests.listForCommunityBoard({
        communityId,
        viewerUserId,
        limit: size,
        ...(kind ? { kind } : {}),
      }),
      this.offers.listForCommunityBoard(viewerUserId, communityId, size, kind),
    ]);
    return offers.length ? { ...requests, offers } : requests;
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

  private async requireCommunityRequestMembership(
    viewerUserId: string,
    communityId: string,
    kind?: RideCommunityKind,
  ) {
    const canView = await this.communityMemberships.isActiveMemberOfCommunity(
      viewerUserId,
      communityId,
      kind,
    );
    if (!canView) {
      throw new RideError(
        "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN",
        "Community Ride requests are visible only to active members of the selected community",
      );
    }
  }

  async listMyRideRequestAudienceCommunities(actorUserId: string) {
    return this.communityMemberships.listActiveMembershipCommunities(actorUserId);
  }

  async requireWhistleRead(viewerUserId: string, rideRequestId: string) {
    const context = await this.requests.getCommunityWhistleContext({ viewerUserId, rideRequestId });
    if (!context) {
      throw new RideError(
        "RIDE_WHISTLE_FORBIDDEN",
        "Ride Whistle access requires an active Ride request audience",
      );
    }
    return { ownerUserId: context.requesterUserId };
  }

  /** The public board of an OPEN Request: every audience member posts, the Request owner included. */
  requireWhistlePost(actorUserId: string, rideRequestId: string) {
    return this.requireWhistleRead(actorUserId, rideRequestId);
  }

  async replaceOfferVehiclePhoto(
    driverUserId: string,
    rideOfferId: string,
    input: RideVehiclePhotoUploadInput,
  ): Promise<RideVehiclePhotoMetadata> {
    await this.requireOfferOwner(driverUserId, rideOfferId);
    const contentType = normalizeVehiclePhotoContentType(input.contentType);
    if (!RIDE_VEHICLE_PHOTO_TYPES.has(contentType)) {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_TYPE_INVALID",
        "Ride vehicle photo must be JPEG, PNG, or WebP",
      );
    }
    if (!input.body.byteLength) {
      throw new RideError("RIDE_VEHICLE_PHOTO_REQUIRED", "Ride vehicle photo bytes are required");
    }
    if (input.body.byteLength > RIDE_VEHICLE_PHOTO_MAX_BYTES) {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_TOO_LARGE",
        "Ride vehicle photo must be 5 MB or smaller",
      );
    }
    if (!this.storage) {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_STORAGE_NOT_CONFIGURED",
        "Ride vehicle photo storage is not configured",
      );
    }

    try {
      await inspectMedia({
        body: input.body,
        contentType: contentType as MediaInputContentType,
        profile: PHOTO_STANDARD,
        maxInputBytes: RIDE_VEHICLE_PHOTO_MAX_BYTES,
      });
    } catch (error) {
      if (error instanceof MediaProcessingError) {
        throw new RideError(
          "RIDE_VEHICLE_PHOTO_TYPE_INVALID",
          "Ride vehicle photo must be a valid JPEG, PNG, or WebP image up to 40 megapixels",
        );
      }
      throw error;
    }

    const photoId = randomUUID();
    const objectKey = rideVehiclePhotoObjectKey(rideOfferId, photoId);
    let uploadedKey: string | null = null;

    try {
      await this.vehiclePhotos.prepareUpload(photoId, rideOfferId, objectKey);
      const stored = await this.storage.put(objectKey, input.body, contentType);
      if (stored.key !== objectKey) {
        throw new Error("Ride vehicle-photo storage returned an unexpected object key");
      }
      uploadedKey = objectKey;
      const current = await this.vehiclePhotos.replacePreparedUploadForOwner({
        photoId,
        rideOfferId,
        driverUserId,
        photo: {
          objectKey: stored.key,
          contentType: stored.contentType,
          sizeBytes: stored.sizeBytes,
        },
      });
      if (!current) {
        throw new RideError("RIDE_OFFER_NOT_MUTABLE", "Ride offer is closed to photo changes");
      }
      uploadedKey = null;
      return publicVehiclePhotoMetadata(current);
    } catch (error) {
      if (uploadedKey) {
        try {
          await this.storage.remove(uploadedKey);
        } catch {
          // The durable pre-write reconciliation intent remains pending.
        }
      }
      if (error instanceof RideError) throw error;
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_UPLOAD_FAILED",
        "Ride vehicle photo could not be saved",
      );
    }
  }

  async deleteOfferVehiclePhoto(driverUserId: string, rideOfferId: string): Promise<void> {
    await this.requireOfferOwner(driverUserId, rideOfferId);
    const deleted = await this.vehiclePhotos.deleteForOwner(rideOfferId, driverUserId);
    if (!deleted) {
      throw new RideError("RIDE_VEHICLE_PHOTO_NOT_FOUND", "Ride vehicle photo not found");
    }
  }

  async getPublicOfferVehiclePhoto(rideOfferId: string): Promise<StoredObject> {
    await this.getPublicOffer(rideOfferId);
    return this.readOfferVehiclePhoto(rideOfferId);
  }

  async getAuthorizedOfferVehiclePhoto(
    viewerUserId: string,
    rideOfferId: string,
  ): Promise<StoredObject> {
    await this.getAuthorizedOfferHistory(viewerUserId, rideOfferId);
    return this.readOfferVehiclePhoto(rideOfferId);
  }

  private async readOfferVehiclePhoto(rideOfferId: string): Promise<StoredObject> {
    const metadata = await this.vehiclePhotos.getForOffer(rideOfferId);
    if (!metadata) {
      throw new RideError("RIDE_VEHICLE_PHOTO_NOT_FOUND", "Ride vehicle photo not found");
    }
    if (!this.storage) {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_STORAGE_NOT_CONFIGURED",
        "Ride vehicle photo storage is not configured",
      );
    }
    try {
      return await this.storage.get(metadata.objectKey);
    } catch {
      throw new RideError(
        "RIDE_VEHICLE_PHOTO_UNAVAILABLE",
        "Ride vehicle photo is temporarily unavailable",
      );
    }
  }

  private async setOfferStatus(
    driverUserId: string,
    rideOfferId: string,
    status: RideOfferStatus,
    options: { readonly endedEarly?: boolean } = {},
  ) {
    await this.requireOfferOwner(driverUserId, rideOfferId);

    return this.withRidePolicy(async () => {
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

  private async setRequestStatus(
    requesterUserId: string,
    rideRequestId: string,
    status: RideRequestStatus,
  ) {
    await this.requireRequestOwner(requesterUserId, rideRequestId);

    return this.withRidePolicy(async () => {
      const updated = await this.requests.updateStatus(rideRequestId, requesterUserId, status);
      if (!updated) {
        throw new RideError(
          "RIDE_REQUEST_STATUS_NOT_CHANGED",
          "Ride request status could not be changed",
        );
      }
      return updated;
    });
  }

  private async driverSetParticipationStatus(
    driverUserId: string,
    rideOfferId: string,
    participationId: string,
    status: Extract<RideParticipationStatus, "ACCEPTED" | "REJECTED">,
  ) {
    await this.requireOfferOwner(driverUserId, rideOfferId);

    return this.withRidePolicy(async () => {
      const participation = await this.participations.updateParticipationStatus({
        rideOfferId,
        participationId,
        actorUserId: driverUserId,
        status,
      });
      if (!participation) {
        throw new RideError(
          "RIDE_PARTICIPATION_STATUS_NOT_CHANGED",
          "Ride participation status could not be changed",
        );
      }
      return participation;
    });
  }

  private async requireOfferOwner(driverUserId: string, rideOfferId: string) {
    const offer = await this.offers.getForOwner(rideOfferId, driverUserId);
    if (!offer) {
      throw new RideError("RIDE_OFFER_MANAGE_FORBIDDEN", "Ride offer owner access required");
    }
    return offer;
  }

  private async requireRequestOwner(requesterUserId: string, rideRequestId: string) {
    const request = await this.requests.getForRequester(rideRequestId, requesterUserId);
    if (!request) {
      throw new RideError("RIDE_REQUEST_MANAGE_FORBIDDEN", "Ride request owner access required");
    }
    return request;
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

  private async validateDestination(
    destination: RideOfferCreateInput["destination"] | RideRequestCreateInput["destination"],
  ): Promise<{ readonly eventType: RideEventType | null }> {
    if (destination.type === "EVENT") {
      const event = await this.events.resolveRideDestinationEvent(destination.eventId);
      if (!event || event.status !== "PUBLISHED") {
        throw new RideError(
          "RIDE_DESTINATION_EVENT_NOT_FOUND",
          "Published Ride destination Event not found",
        );
      }
      return { eventType: event.type };
    }

    if (destination.type === "PLACE") {
      const place = await this.places.resolveRideDestinationPlace(destination.placeId);
      if (!place) {
        throw new RideError(
          "RIDE_DESTINATION_PLACE_NOT_FOUND",
          "Approved Ride destination Place not found",
        );
      }
    }
    return { eventType: null };
  }

  /**
   * Resolves a pickup or origin to its canonical private location. A Place or Event reference
   * is resolved server-side from its canonical map point; a manual location is used as given.
   */
  private async resolvePickup(
    pickup: RidePickupInput | null | undefined,
  ): Promise<ResolvedRidePickup> {
    if (pickup === null || pickup === undefined) {
      return { kind: "NONE", location: null, placeId: null, eventId: null, eventType: null };
    }
    if (!("type" in pickup)) {
      return { kind: "MANUAL", location: pickup, placeId: null, eventId: null, eventType: null };
    }
    if (pickup.type === "PLACE") {
      const place = await this.places.resolveRideDestinationPlace(pickup.placeId);
      if (!place) {
        throw new RideError("RIDE_PICKUP_PLACE_NOT_FOUND", "Approved Ride pickup Place not found");
      }
      const location = canonicalPickupLocation(place);
      if (!location) {
        throw new RideError(
          "RIDE_PICKUP_REFERENCE_WITHOUT_COORDINATES",
          "Ride pickup Place has no map point",
        );
      }
      return { kind: "PLACE", location, placeId: place.id, eventId: null, eventType: null };
    }
    const event = await this.events.resolveRideDestinationEvent(pickup.eventId);
    if (!event || event.status !== "PUBLISHED") {
      throw new RideError("RIDE_PICKUP_EVENT_NOT_FOUND", "Published Ride pickup Event not found");
    }
    const location = event.venue ? canonicalPickupLocation(event.venue) : null;
    if (!location) {
      throw new RideError(
        "RIDE_PICKUP_REFERENCE_WITHOUT_COORDINATES",
        "Ride pickup Event has no venue map point",
      );
    }
    return { kind: "EVENT", location, placeId: null, eventId: event.id, eventType: event.type };
  }

  /**
   * Validates an edit against the stored journey. A ride bound to a Match Day leg or an endpoint
   * policy is always re-validated in full, so a stored endpoint that has since become ineligible
   * cannot be kept. Ordinary rides validate only what the edit changes.
   */
  private async checkJourneyUpdate(
    state: RideJourneyIdentity,
    change: {
      readonly context: RideContext | undefined;
      readonly destination: RideOfferCreateInput["destination"] | undefined;
      readonly pickup: RidePickupInput | null | undefined;
    },
  ): Promise<ResolvedRidePickup | null> {
    const endpointPolicy = state.endpointPolicy ?? null;
    const bound = state.matchDayLeg !== null || endpointPolicy !== null;
    const context = change.context ?? state.context;
    if (state.matchDayLeg && context !== "MATCHDAY") {
      throw new RideError(
        "RIDE_MATCH_DAY_LEG_IMMUTABLE",
        "A Match Day journey direction cannot be removed or moved to another context",
      );
    }
    if (endpointPolicy && context !== "GENERAL") {
      throw new RideError(
        "RIDE_ENDPOINT_POLICY_IMMUTABLE",
        "A HOOMA Places or Pick Me Up journey cannot change its context",
      );
    }
    const destination = change.destination ?? state.destination;
    let destinationEventType: RideEventType | null = null;
    if (change.destination !== undefined || bound) {
      destinationEventType = (await this.validateDestination(destination)).eventType;
    }
    if (change.pickup === undefined && !bound) return null;
    const pickup = await this.resolvePickup(
      change.pickup === undefined ? state.pickup : change.pickup,
    );
    await this.assertJourney({
      context,
      matchDayLeg: state.matchDayLeg,
      endpointPolicy,
      destination,
      destinationEventType,
      pickup,
    });
    return pickup;
  }

  /**
   * The one authority for journey identity on creation and edit. matchDayLeg owns Match Day
   * direction; endpointPolicy owns the endpoint restrictions it cannot express. They never coexist.
   * Endpoints arrive already resolved: Place and Event references were checked for approval,
   * publication and coordinates by validateDestination and resolvePickup.
   */
  private async assertJourney(journey: {
    readonly context: RideContext;
    readonly matchDayLeg: RideMatchDayLeg | null;
    readonly endpointPolicy: RideEndpointPolicy | null;
    readonly destination: RideOfferCreateInput["destination"];
    readonly destinationEventType: RideEventType | null;
    readonly pickup: ResolvedRidePickup;
  }): Promise<void> {
    if (journey.matchDayLeg && journey.endpointPolicy) {
      throw new RideError(
        "RIDE_JOURNEY_CONFLICT",
        "A Match Day direction and an endpoint policy cannot be combined",
      );
    }
    if (journey.endpointPolicy) {
      if (journey.context !== "GENERAL") {
        throw new RideError(
          "RIDE_ENDPOINT_POLICY_CONTEXT_REQUIRED",
          "A HOOMA Places or Pick Me Up journey applies only to ordinary GENERAL requests",
        );
      }
      assertEndpointPolicy(journey.endpointPolicy, journey.destination, journey.pickup);
      return;
    }
    if (journey.matchDayLeg) {
      await this.assertMatchDayJourney({
        context: journey.context,
        leg: journey.matchDayLeg,
        destination: journey.destination,
        destinationEventType: journey.destinationEventType,
        pickup: journey.pickup,
      });
    }
  }

  /** Enforces the endpoint rules of a Match Day journey on the endpoint each direction restricts. */
  private async assertMatchDayJourney(journey: {
    readonly context: RideContext;
    readonly leg: RideMatchDayLeg;
    readonly destination: RideOfferCreateInput["destination"];
    readonly destinationEventType: RideEventType | null;
    readonly pickup: ResolvedRidePickup;
  }): Promise<void> {
    if (journey.context !== "MATCHDAY") {
      throw new RideError(
        "RIDE_MATCH_DAY_CONTEXT_REQUIRED",
        "A Match Day journey direction applies only to Match Day rides",
      );
    }
    if (journey.leg === "TO_GAME") {
      const destination = journey.destination;
      if (destination.type === "EVENT") {
        if (journey.destinationEventType !== "WATCH") {
          throw matchDayDestinationError();
        }
        return;
      }
      if (destination.type === "PLACE") {
        await this.requirePitchPlace(destination.placeId, matchDayDestinationError);
        return;
      }
      if (destination.latitude == null || destination.longitude == null) {
        throw new RideError(
          "RIDE_MATCH_DAY_COORDINATES_REQUIRED",
          "A stadium destination requires confirmed map coordinates",
        );
      }
      return;
    }

    const pickup = journey.pickup;
    if (pickup.kind === "NONE") {
      throw new RideError(
        "RIDE_MATCH_DAY_PICKUP_REQUIRED",
        "An Off The Game pickup requires a HOOMA pitch or a stadium with confirmed map coordinates",
      );
    }
    if (pickup.kind === "PLACE" && pickup.placeId !== null) {
      await this.requirePitchPlace(pickup.placeId, matchDayPickupError);
      return;
    }
    if (pickup.kind === "EVENT") {
      if (pickup.eventType !== "WATCH") throw matchDayPickupError();
      return;
    }
    if (!pickup.location) {
      throw new RideError(
        "RIDE_MATCH_DAY_COORDINATES_REQUIRED",
        "A stadium pickup requires confirmed map coordinates",
      );
    }
  }

  private async requirePitchPlace(placeId: string, error: () => RideError): Promise<void> {
    const pitches = await this.pitches.filterApprovedPitchPlaceIds([placeId]);
    if (!pitches.has(placeId)) throw error();
  }

  private async validateAudienceCommand(
    requesterUserId: string,
    audience: RideRequestCreateInput["audience"],
  ): Promise<void> {
    if (!audience || audience.scope === "GLOBAL") return;
    if (audience.selection === "ALL_CURRENT") {
      const communities =
        await this.communityMemberships.listActiveMembershipCommunities(requesterUserId);
      if (communities.length === 0) {
        throw new RideError(
          "RIDE_REQUEST_COMMUNITY_AUDIENCE_EMPTY",
          "Join or create a HOOMA to share this Ride request with a community",
        );
      }
      return;
    }
    const ids = audience.selection === "SELECTED" ? audience.communityIds : [audience.communityId];
    const memberships = await Promise.all(
      [...new Set(ids)].map((communityId) =>
        this.communityMemberships.isActiveMemberOfCommunity(requesterUserId, communityId),
      ),
    );
    const athleteIds =
      audience.selection === "SELECTED" ? (audience.athletesCommunityIds ?? []) : [];
    const athletes = athleteIds.length
      ? ((await this.communityMemberships.listActiveMembershipAthletes?.(requesterUserId)) ?? [])
      : [];
    if (
      memberships.some((isMember) => !isMember) ||
      athleteIds.some((id) => !athletes.some((target) => target.id === id))
    ) {
      throw new RideError(
        "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN",
        "Community target is not available for this Ride request",
      );
    }
  }

  private async withRidePolicy<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof RidePolicyError) {
        throw new RideError(error.code, error.message);
      }
      throw error;
    }
  }
}

function destinationLabelForPreview(
  destination: PublicRideOffer["destination"] | PublicRideRequest["destination"],
): string {
  switch (destination.type) {
    case "EVENT":
      return `Event ${destination.title}`;
    case "PLACE":
      return destination.name;
    case "CUSTOM":
      return destination.label;
  }
}

function normalizeOfferListInput(input: PublicRideOfferListInput): RideOfferListInput {
  return { ...input, limit: normalizeLimit(input.limit) };
}

function normalizeRequestListInput(input: PublicRideRequestListInput): RideRequestListInput {
  return { ...input, limit: normalizeLimit(input.limit) };
}

function normalizeMineQuery(input: RideMineQuery): RideMineListQuery {
  return rideMineQuerySchema.parse(input);
}

function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined) return DEFAULT_LIST_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIST_LIMIT);
}

function normalizeVehiclePhotoContentType(contentType: string): string {
  return contentType.split(";")[0]?.trim().toLowerCase() ?? "";
}

function rideVehiclePhotoObjectKey(rideOfferId: string, photoId: string): string {
  return `ride-offer-vehicles/${rideOfferId}/${photoId}`;
}

function publicVehiclePhotoMetadata(photo: RideVehiclePhotoMetadata): RideVehiclePhotoMetadata {
  return {
    id: photo.id,
    rideOfferId: photo.rideOfferId,
    contentType: photo.contentType,
    sizeBytes: photo.sizeBytes,
    createdAt: photo.createdAt,
    updatedAt: photo.updatedAt,
  };
}
