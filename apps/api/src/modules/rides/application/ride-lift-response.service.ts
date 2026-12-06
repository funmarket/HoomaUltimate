import type {
  RideLiftResponseForOwner,
  RideLiftResponseForResponder,
  RideLiftResponseReceipt,
} from "@hooma/contracts/rides";
import type { UserPresentationReader } from "../../identity/application/user-presentation.reader.js";
import { RideError } from "../domain/ride-error.js";
import type {
  RideLiftResponseRecord,
  RideLiftResponseRepository,
} from "./ride-lift-response.repository.js";

const RECEIPT_LIMIT = 50;

/**
 * Ride-owned lift responses. Authorization that decides a write lives in the repository
 * transaction; this service only maps domain failures to errors, enforces ownership and shapes
 * DTOs. Reads re-check visibility on every call, so a removed member loses access immediately.
 */
export class RideLiftResponseService {
  constructor(
    private readonly repository: RideLiftResponseRepository,
    private readonly userPresentations: UserPresentationReader,
  ) {}

  async createResponse(
    responderUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseForResponder> {
    const result = await this.repository.createPending({
      rideRequestId,
      responderUserId,
      now: new Date(),
    });
    if (!result.ok) throw new RideError(result.code, liftMessage(result.code));
    return toResponderView(result.response);
  }

  async getMyResponse(
    responderUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseForResponder | null> {
    await this.requireVisible(responderUserId, rideRequestId);
    const response = await this.repository.findResponseByResponder(rideRequestId, responderUserId);
    return response ? toResponderView(response) : null;
  }

  /** Private receipt: the responder's own reply and minimal safe context, reloadable after close. */
  async getMyReceipt(
    responderUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseReceipt> {
    const receipt = await this.repository.findReceipt(responderUserId, rideRequestId);
    if (!receipt)
      throw new RideError(
        "RIDE_LIFT_RESPONSE_NOT_FOUND",
        liftMessage("RIDE_LIFT_RESPONSE_NOT_FOUND"),
      );
    return receipt;
  }

  listMyReceipts(responderUserId: string): Promise<RideLiftResponseReceipt[]> {
    return this.repository.listReceipts(responderUserId, RECEIPT_LIMIT);
  }

  async withdrawMyResponse(
    responderUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseForResponder> {
    const result = await this.repository.withdrawPending(rideRequestId, responderUserId);
    if (!result.ok) throw new RideError(result.code, liftMessage(result.code));
    return toResponderView(result.response);
  }

  async listForOwner(
    ownerUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseForOwner[]> {
    await this.requireOwner(ownerUserId, rideRequestId);
    const responses = await this.repository.listResponses(rideRequestId);
    const presentations = await this.userPresentations.findByUserIds(
      responses.map((response) => response.responderUserId),
    );
    const byUserId = new Map(
      presentations.map((presentation) => [presentation.userId, presentation]),
    );
    return responses.map((response) => {
      const presentation = byUserId.get(response.responderUserId);
      return {
        ...toResponderView(response),
        responder: {
          userId: response.responderUserId,
          displayName: presentation?.displayName ?? "HOOMA member",
          username: presentation?.username ?? "",
          photoUrl: presentation?.photoUrl ?? null,
        },
      };
    });
  }

  async decideForOwner(
    ownerUserId: string,
    rideRequestId: string,
    responseId: string,
    action: "ACCEPT" | "DECLINE",
  ): Promise<RideLiftResponseForResponder> {
    const result = await this.repository.resolveForOwner({
      rideRequestId,
      ownerUserId,
      responseId,
      action,
      now: new Date(),
    });
    if (!result.ok) throw new RideError(result.code, liftMessage(result.code));
    return toResponderView(result.response);
  }

  private async requireOwner(ownerUserId: string, rideRequestId: string): Promise<void> {
    const requesterUserId = await this.repository.findRequestOwner(rideRequestId);
    if (!requesterUserId) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    if (requesterUserId !== ownerUserId) {
      throw new RideError("RIDE_REQUEST_MANAGE_FORBIDDEN", "Ride request owner access required");
    }
  }

  private async requireVisible(viewerUserId: string, rideRequestId: string): Promise<void> {
    if (!(await this.repository.canViewerSeeRequest(rideRequestId, viewerUserId))) {
      throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    }
  }
}

function toResponderView(response: RideLiftResponseRecord): RideLiftResponseForResponder {
  return {
    id: response.id,
    rideRequestId: response.rideRequestId,
    status: response.status,
    createdAt: response.createdAt.toISOString(),
    updatedAt: response.updatedAt.toISOString(),
    resolvedAt: response.resolvedAt?.toISOString() ?? null,
  };
}

function liftMessage(code: string): string {
  switch (code) {
    case "RIDE_LIFT_RESPONSE_NOT_FOUND":
      return "Lift response not found";
    case "RIDE_LIFT_RESPONSE_NOT_PENDING":
      return "This lift response is no longer pending";
    case "RIDE_LIFT_REQUEST_ALREADY_MATCHED":
      return "This Ride request already has an accepted lift";
    case "RIDE_LIFT_RESPONSE_EXISTS":
      return "You have already responded to this Ride request";
    case "RIDE_LIFT_RESPONSE_SELF_FORBIDDEN":
      return "You cannot give a lift on your own Ride request";
    case "RIDE_REQUEST_NOT_MUTABLE":
      return "This Ride request is no longer open";
    case "RIDE_REQUEST_NOT_FOUND":
      return "Ride request not found";
    case "RIDE_REQUEST_MANAGE_FORBIDDEN":
      return "Ride request owner access required";
    default:
      return "Lift response could not be changed";
  }
}
