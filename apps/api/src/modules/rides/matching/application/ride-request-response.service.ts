import { isSelectedResponseLive } from "@hooma/domain/rides";
import type {
  RideMineResponseList,
  RideMineResponseQuery,
  RideRequestResponse,
  RideRequestResponseListForOwner,
  RideRequestResponseOwnerQuery,
  RideRequestResponseState,
} from "@hooma/contracts/ride-request-responses";
import {
  rideMineResponseQuerySchema,
  rideRequestResponseOwnerQuerySchema,
} from "@hooma/contracts/ride-request-responses";
import type { UserPresentationReader } from "../../../identity/application/user-presentation.reader.js";
import { RideError } from "../../shared/domain/ride-error.js";
import { isDriverSelectionRequest } from "../../shared/domain/ride-request-response-policy.js";
import type { RideRequestRepository } from "../../requests/application/ride-request.repository.js";
import type {
  RideRequestResponseRepository,
  RideRespondableRequest,
} from "./ride-request-response.repository.js";

/**
 * Driver responses to Match Day, HOOMA Places, Pick Me Up and one-driver Requests. Ride owns the model; the actor
 * always comes from authentication, and the saved audience is the existing Request audience authority.
 */
export class RideRequestResponseService {
  constructor(
    private readonly responses: RideRequestResponseRepository,
    private readonly requests: RideRequestRepository,
    private readonly userPresentations: UserPresentationReader,
  ) {}

  // Eligibility (audience, self, expiry) is decided inside the repository write under the Request lock.
  respond(driverUserId: string, rideRequestId: string): Promise<RideRequestResponse> {
    return this.responses.submit({ rideRequestId, driverUserId });
  }

  async getMyResponseState(
    driverUserId: string,
    rideRequestId: string,
  ): Promise<RideRequestResponseState> {
    const request = await this.requireRequest(rideRequestId);
    const response = await this.responses.getForDriver(rideRequestId, driverUserId);
    if (response) {
      const selectionLive = isSelectedResponseLive({
        responseStatus: response.status,
        requestStatus: request.status,
      });
      const shared = selectionLive
        ? await this.responses.getSharedPickup({ rideRequestId, driverUserId })
        : null;
      // The consent grant instant is server-internal: the client receives only the pickup itself.
      const sharedPickup = shared
        ? { label: shared.label, latitude: shared.latitude, longitude: shared.longitude }
        : null;
      return {
        response,
        canRespond: false,
        selectionLive,
        sharedPickup,
        requestedDepartureAt: selectionLive ? request.desiredDepartureAt.toISOString() : null,
        matchDayLeg: selectionLive ? request.matchDayLeg : null,
        endpointPolicy: selectionLive ? request.endpointPolicy : null,
        teams: selectionLive ? request.teams : null,
      };
    }
    const open = request.status === "OPEN" && request.expiresAt.getTime() > Date.now();
    return {
      response: null,
      canRespond: open && (await this.mayRespond(driverUserId, request)),
      selectionLive: false,
      requestedDepartureAt: null,
      matchDayLeg: null,
      endpointPolicy: null,
      teams: null,
      sharedPickup: null,
    };
  }

  async listForRequester(
    requesterUserId: string,
    rideRequestId: string,
    input: RideRequestResponseOwnerQuery = {},
  ): Promise<RideRequestResponseListForOwner> {
    const page = await this.responses.listForRequester(
      rideRequestId,
      requesterUserId,
      rideRequestResponseOwnerQuerySchema.parse(input),
    );
    if (!page) {
      throw new RideError("RIDE_REQUEST_MANAGE_FORBIDDEN", "Ride request owner access required");
    }
    const records = page.items;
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
      nextCursor: page.nextCursor,
    };
  }

  /** Private Whistle of a live selection: the Request owner and the selected driver only. */
  async requireResponseWhistle(viewerUserId: string, responseId: string): Promise<void> {
    const allowed = await this.responses.canUseCoordination({ responseId, viewerUserId });
    if (!allowed) {
      throw new RideError(
        "RIDE_REQUEST_RESPONSE_WHISTLE_FORBIDDEN",
        "Ride Whistle is open only to the Request owner and the selected driver",
      );
    }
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

  shareMeetingPoint(requesterUserId: string, rideRequestId: string, responseId: string) {
    return this.responses.setMeetingPointShared({
      rideRequestId,
      responseId,
      requesterUserId,
      shared: true,
    });
  }

  revokeMeetingPoint(requesterUserId: string, rideRequestId: string, responseId: string) {
    return this.responses.setMeetingPointShared({
      rideRequestId,
      responseId,
      requesterUserId,
      shared: false,
    });
  }

  confirmPickup(actorUserId: string, rideRequestId: string, responseId: string) {
    return this.responses.setPickupConfirmation({
      rideRequestId,
      responseId,
      actorUserId,
      confirmed: true,
    });
  }

  clearPickupConfirmation(actorUserId: string, rideRequestId: string, responseId: string) {
    return this.responses.setPickupConfirmation({
      rideRequestId,
      responseId,
      actorUserId,
      confirmed: false,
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
    if (request.audienceScope === "DRIVER") return request.invitedDriverUserId === driverUserId;
    if (request.audienceScope === "GLOBAL") return true;
    // The existing Request visibility rule: a Community Request the driver can already see. The write
    // path applies the same rule again at save time.
    const visible = await this.requests.getCommunityWhistleContext({
      viewerUserId: driverUserId,
      rideRequestId: request.id,
    });
    return visible !== null;
  }
}
