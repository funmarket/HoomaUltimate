import type {
  RideCommunityBoardOffer,
  RideCommunityKind,
  RideRequestAudienceCommand,
  RideRequestCreateInput,
  RideRequestStatus,
  RideRequestUpdateInput,
} from "@hooma/contracts/rides";
import { RideError } from "../../shared/domain/ride-error.js";
import { isDriverSelectionRequest } from "../../shared/domain/ride-request-response-policy.js";
import { resolveRideRequestTeams } from "../domain/ride-request-teams.js";
import type { RideCommunityMembershipReader } from "../../shared/application/ride-community-membership.reader.js";
import {
  createRideOnce,
  splitRideCreation,
  type RideCreation,
} from "../../shared/application/ride-create-once.js";
import type { RideJourneyValidator } from "../../shared/application/ride-journey.validator.js";
import { type ResolvedRidePickup } from "../../shared/application/ride-journey.validator.js";
import { normalizeLimit } from "../../shared/application/ride-list-limit.js";
import type {
  RideRequestAudienceRecord,
  RideRequestCreateRecord,
  RideRequestListInput,
  RideRequestRepository,
  RideRequestUpdateRecord,
} from "./ride-request.repository.js";
import { withRidePolicy } from "../../shared/application/ride-with-policy.js";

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

/** The Offers shown beside Requests on a community's Ride board. */
export interface CommunityBoardOffers {
  listForCommunityBoard(
    userId: string,
    communityId: string,
    limit: number,
    kind?: RideCommunityKind,
  ): Promise<RideCommunityBoardOffer[]>;
}

/** Turns the username of a driver who can be asked for a trip into their account. */
export interface TripDrivers {
  findTripDriver(username: string): Promise<string | null>;
}

/** Ride Requests: the requester lifecycle, community audience and public/community reads. */
export class RideRequestService {
  constructor(
    private readonly requests: RideRequestRepository,
    private readonly communityMemberships: RideCommunityMembershipReader,
    private readonly journey: RideJourneyValidator,
    private readonly offers: CommunityBoardOffers,
    private readonly drivers: TripDrivers,
  ) {}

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

  async getInvitedRequest(driverUserId: string, rideRequestId: string) {
    const request = await this.requests.getForInvitedDriver(rideRequestId, driverUserId);
    if (!request) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    return request;
  }

  async getMyRequest(requesterUserId: string, rideRequestId: string) {
    return this.requireRequestOwner(requesterUserId, rideRequestId);
  }

  async createRequest(requesterUserId: string, input: RideRequestCreateInput) {
    const { details, creation } = splitRideCreation(input);
    return createRideOnce(
      creation,
      (key) => this.requests.findCreated(requesterUserId, key),
      () => this.publishRequest(requesterUserId, details, creation),
    );
  }

  private async publishRequest(
    requesterUserId: string,
    input: Omit<RideRequestCreateInput, "idempotencyKey">,
    creation: RideCreation | null,
  ) {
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
    const teams = resolveRideRequestTeams(
      { matchDayLeg: input.matchDayLeg ?? null, destination: input.destination, pickup },
      input.teams,
    );
    const audience = await this.resolveAudience(requesterUserId, input.audience);
    return withRidePolicy(() =>
      this.requests.create(requesterUserId, {
        ...input,
        ...requestPickupWriteFields(pickup),
        audience,
        teams: teams ?? null,
        creation,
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
    const { pickupLocation, teams: teamsInput, ...fields } = input;
    const pickup = await this.journey.checkJourneyUpdate(state, {
      context: input.context,
      destination: input.destination,
      pickup: pickupLocation,
    });
    const teams = resolveRideRequestTeams(
      {
        matchDayLeg: state.matchDayLeg,
        destination: input.destination ?? state.destination,
        pickup,
      },
      teamsInput,
    );
    const pickupWrite =
      pickupLocation !== undefined && pickup ? requestPickupWriteFields(pickup) : {};

    return withRidePolicy(async () => {
      const updated = await this.requests.update(rideRequestId, requesterUserId, {
        ...fields,
        ...pickupWrite,
        teams,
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
    // Match Day, HOOMA Places, Pick Me Up and one-driver Requests are matched by selecting a responding driver.
    if (isDriverSelectionRequest({ ...request, audienceScope: request.audience.scope })) {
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

  /** A chosen driver must show their finished Driver Card, and nobody can ask themselves. */
  private async resolveAudience(
    requesterUserId: string,
    audience: RideRequestCreateInput["audience"],
  ): Promise<RideRequestAudienceRecord | undefined> {
    if (audience?.scope !== "DRIVER") {
      await this.validateAudienceCommand(requesterUserId, audience);
      return audience;
    }
    const driverUserId = await this.drivers.findTripDriver(audience.username);
    if (!driverUserId || driverUserId === requesterUserId) {
      throw new RideError(
        "RIDE_REQUEST_DRIVER_NOT_AVAILABLE",
        "This driver cannot be asked for a trip right now",
      );
    }
    return { scope: "DRIVER", driverUserId };
  }

  private async validateAudienceCommand(
    requesterUserId: string,
    audience: RideRequestAudienceCommand | undefined,
  ): Promise<void> {
    if (!audience || audience.scope === "GLOBAL") return;
    if (audience.selection === "ALL_CURRENT") {
      const communities =
        await this.communityMemberships.listActiveMembershipCommunities(requesterUserId);
      if (communities.length === 0) {
        throw new RideError(
          "RIDE_REQUEST_COMMUNITY_AUDIENCE_EMPTY",
          "Join or create a HOOMA before sharing this Ride request with your HOOMAs",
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
        "Sharing group is not available for this Ride request",
      );
    }
  }
}
