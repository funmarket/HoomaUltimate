import type {
  RideRequestCreateInput,
  RideRequestStatus,
  RideRequestUpdateInput,
} from "@hooma/contracts/rides";
import { RideError } from "../domain/ride-error.js";
import { isDriverSelectionRequest } from "../domain/ride-request-response-policy.js";
import type { RideCommunityMembershipReader } from "./ride-community-membership.reader.js";
import type { RideJourneyValidator} from "./ride-journey.validator.js";
import { type ResolvedRidePickup } from "./ride-journey.validator.js";
import { normalizeLimit } from "./ride-list-limit.js";
import type {
  RideRequestCreateRecord,
  RideRequestListInput,
  RideRequestRepository,
  RideRequestUpdateRecord,
} from "./ride-request.repository.js";
import { withRidePolicy } from "./ride-with-policy.js";

function requestPickupWriteFields(pickup: ResolvedRidePickup) {
  return {
    pickupLocation: pickup.location,
    pickupPlaceId: pickup.placeId,
    pickupEventId: pickup.eventId,
  };
}

function normalizeRequestListInput(input: PublicRideRequestListInput): RideRequestListInput {
  return { ...input, limit: normalizeLimit(input.limit) };
}

type PublicRideRequestListInput = Omit<RideRequestListInput, "limit"> & { readonly limit?: number };

/** Ride Requests: the requester lifecycle, community audience and public/community reads. */
export class RideRequestService {
  constructor(
    private readonly requests: RideRequestRepository,
    private readonly communityMemberships: RideCommunityMembershipReader,
    private readonly journey: RideJourneyValidator,
  ) {}

  listPublicRequests(input: PublicRideRequestListInput = {}) {
    return this.requests.listPublic(normalizeRequestListInput(input));
  }

  async getPublicRequest(rideRequestId: string) {
    const request = await this.requests.getPublic(rideRequestId);
    if (!request) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    return request;
  }

  async getCommunityRequest(viewerUserId: string, communityId: string, rideRequestId: string) {
    const request = await this.requests.getForCommunity({
      viewerUserId,
      communityId,
      rideRequestId,
    });
    if (!request) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    return request;
  }

  async getMyRequest(requesterUserId: string, rideRequestId: string) {
    return this.requireRequestOwner(requesterUserId, rideRequestId);
  }

  async createRequest(requesterUserId: string, input: RideRequestCreateInput) {
    if (new Date(input.expiresAt) <= new Date()) {
      throw new RideError("RIDE_REQUEST_NOT_MUTABLE", "Ride request expiry must be in the future");
    }
    const destination = await this.journey.validateDestination(input.destination);
    const pickup = await this.journey.resolvePickup(input.pickupLocation);
    await this.journey.assertJourney({
      context: input.context ?? "MATCHDAY",
      matchDayLeg: input.matchDayLeg ?? null,
      endpointPolicy: input.endpointPolicy ?? null,
      destination: input.destination,
      destinationEventType: destination.eventType,
      pickup,
    });
    await this.validateAudienceCommand(requesterUserId, input.audience);
    return withRidePolicy(() =>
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
    const pickup = await this.journey.checkJourneyUpdate(state, {
      context: input.context,
      destination: input.destination,
      pickup: pickupLocation,
    });
    const pickupWrite =
      pickupLocation !== undefined && pickup ? requestPickupWriteFields(pickup) : {};

    return withRidePolicy(async () => {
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

  async listCommunityRequests(
    viewerUserId: string,
    communityId: string,
    input: PublicRideRequestListInput = {},
  ) {
    const canView = await this.communityMemberships.isActiveMemberOfCommunity(
      viewerUserId,
      communityId,
    );
    if (!canView) {
      throw new RideError(
        "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN",
        "Community Ride requests are visible only to active HOOMA members",
      );
    }
    return this.requests.listForCommunity({
      communityId,
      viewerUserId,
      limit: normalizeLimit(input.limit),
      ...(input.cursor ? { cursor: input.cursor } : {}),
    });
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

  private async setRequestStatus(
    requesterUserId: string,
    rideRequestId: string,
    status: RideRequestStatus,
  ) {
    await this.requireRequestOwner(requesterUserId, rideRequestId);

    return withRidePolicy(async () => {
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

  private async requireRequestOwner(requesterUserId: string, rideRequestId: string) {
    const request = await this.requests.getForRequester(rideRequestId, requesterUserId);
    if (!request) {
      throw new RideError("RIDE_REQUEST_MANAGE_FORBIDDEN", "Ride request owner access required");
    }
    return request;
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
    const isMember = await this.communityMemberships.isActiveMemberOfCommunity(
      requesterUserId,
      audience.communityId,
    );
    if (!isMember) {
      throw new RideError(
        "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN",
        "Community target is not available for this Ride request",
      );
    }
  }
}
