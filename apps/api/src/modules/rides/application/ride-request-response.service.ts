import type {
  RideMineResponseList,
  RideMineResponseQuery,
  RideRequestResponse,
  RideRequestResponseListForOwner,
  RideRequestResponseState,
} from "@hooma/contracts/ride-request-responses";
import { rideMineResponseQuerySchema } from "@hooma/contracts/ride-request-responses";
import type { UserPresentationReader } from "../../identity/application/user-presentation.reader.js";
import { RideError } from "../domain/ride-error.js";
import { isDriverSelectionRequest } from "../domain/ride-request-response-policy.js";
import type { RideCommunityMembershipReader } from "./ride-community-membership.reader.js";
import type { RideRequestRepository } from "./ride-request.repository.js";
import type {
  RideRequestResponseRepository,
  RideRespondableRequest,
} from "./ride-request-response.repository.js";

/**
 * Driver responses to Match Day, HOOMA Places and Pick Me Up Requests. Ride owns the model; the actor
 * always comes from authentication, and the saved audience is the existing Request audience authority.
 */
export class RideRequestResponseService {
  constructor(
    private readonly responses: RideRequestResponseRepository,
    private readonly requests: RideRequestRepository,
    private readonly userPresentations: UserPresentationReader,
    private readonly communityMemberships: RideCommunityMembershipReader,
  ) {}

  async respond(driverUserId: string, rideRequestId: string): Promise<RideRequestResponse> {
    const request = await this.requireRequest(rideRequestId);
    // A repeated submission is the saved response; it needs no new audience decision.
    const existing = await this.responses.getForDriver(rideRequestId, driverUserId);
    if (existing) return existing;

    if (!(await this.mayRespond(driverUserId, request))) throw responseForbidden();
    return this.responses.submit({ rideRequestId, driverUserId });
  }

  async getMyResponseState(
    driverUserId: string,
    rideRequestId: string,
  ): Promise<RideRequestResponseState> {
    const request = await this.requireRequest(rideRequestId);
    const response = await this.responses.getForDriver(rideRequestId, driverUserId);
    if (response) return { response, canRespond: false };
    const open = request.status === "OPEN" && request.expiresAt.getTime() > Date.now();
    return {
      response: null,
      canRespond: open && (await this.mayRespond(driverUserId, request)),
    };
  }

  async listForRequester(
    requesterUserId: string,
    rideRequestId: string,
  ): Promise<RideRequestResponseListForOwner> {
    const records = await this.responses.listForRequester(rideRequestId, requesterUserId);
    if (!records) {
      throw new RideError("RIDE_REQUEST_MANAGE_FORBIDDEN", "Ride request owner access required");
    }
    const presentations = await this.userPresentations.findByUserIds(
      records.map((record) => record.driverUserId),
    );
    const byUserId = new Map(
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
      items: records.map(({ driverUserId, ...response }) => ({
        ...response,
        driver: byUserId.get(driverUserId) ?? null,
      })),
    };
  }

  accept(requesterUserId: string, rideRequestId: string, responseId: string) {
    return this.responses.decide({
      rideRequestId,
      responseId,
      requesterUserId,
      decision: "ACCEPTED",
    });
  }

  reject(requesterUserId: string, rideRequestId: string, responseId: string) {
    return this.responses.decide({
      rideRequestId,
      responseId,
      requesterUserId,
      decision: "REJECTED",
    });
  }

  listMine(driverUserId: string, input: RideMineResponseQuery = {}): Promise<RideMineResponseList> {
    return this.responses.listForDriver(driverUserId, rideMineResponseQuerySchema.parse(input));
  }

  private async requireRequest(rideRequestId: string): Promise<RideRespondableRequest> {
    const request = await this.responses.getRespondableRequest(rideRequestId);
    if (!request) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    return request;
  }

  private async mayRespond(driverUserId: string, request: RideRespondableRequest) {
    if (request.requesterUserId === driverUserId || !isDriverSelectionRequest(request)) {
      return false;
    }
    if (request.audienceScope === "GLOBAL") return true;
    // The Request's saved Community audience, with the requester and the driver still active members.
    const audience = await this.requests.getCommunityWhistleContext({
      viewerUserId: driverUserId,
      rideRequestId: request.id,
    });
    return audience !== null;
  }
}

function responseForbidden(): RideError {
  return new RideError(
    "RIDE_REQUEST_RESPONSE_FORBIDDEN",
    "This Ride request does not accept your response",
  );
}
