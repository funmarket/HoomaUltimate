import type {
  RideLiftResponseForOwner,
  RideLiftResponseForResponder,
} from "@hooma/contracts/rides";
import type { UserPresentationReader } from "../../identity/application/user-presentation.reader.js";
import { RideError } from "../domain/ride-error.js";
import type {
  RideLiftRequestGate,
  RideLiftResponseRecord,
  RideLiftResponseRepository,
} from "./ride-lift-response.repository.js";

/**
 * Ride-owned lift responses. Visibility re-uses the same audience rule as the scoped Ride
 * reads: GLOBAL is public, a COMMUNITY or ATHLETES_COMMUNITY request is visible only when the
 * viewer AND the requester are active members of the same targeted community. Outsiders get
 * the same not-found answer as the scoped reads. Membership is re-checked on every call.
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
    const gate = await this.requireGate(rideRequestId);
    if (gate.requesterUserId === responderUserId) {
      throw new RideError(
        "RIDE_LIFT_RESPONSE_SELF_FORBIDDEN",
        "You cannot give a lift on your own Ride request",
      );
    }
    this.assertOpen(gate, new Date());
    await this.assertVisibleToResponder(responderUserId, gate);

    const created = await this.repository.createPending(rideRequestId, responderUserId);
    if (!created.ok) {
      throw new RideError(
        "RIDE_LIFT_RESPONSE_EXISTS",
        "You have already responded to this Ride request",
      );
    }
    return toResponderView(created.response);
  }

  async getMyResponse(
    responderUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseForResponder | null> {
    const gate = await this.requireGate(rideRequestId);
    await this.assertVisibleToResponder(responderUserId, gate);
    const response = await this.repository.findResponseByResponder(rideRequestId, responderUserId);
    return response ? toResponderView(response) : null;
  }

  async withdrawMyResponse(
    responderUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseForResponder> {
    await this.requireGate(rideRequestId);
    const result = await this.repository.withdrawPending(rideRequestId, responderUserId);
    if (!result.ok) throw new RideError(result.code, liftMessage(result.code));
    return toResponderView(result.response);
  }

  async listForOwner(
    ownerUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseForOwner[]> {
    const gate = await this.requireGate(rideRequestId);
    this.assertOwner(gate, ownerUserId);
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
    const gate = await this.requireGate(rideRequestId);
    this.assertOwner(gate, ownerUserId);
    const now = new Date();
    if (action === "ACCEPT") {
      this.assertOpen(gate, now);
      const response = await this.repository.findResponseById(rideRequestId, responseId);
      if (!response)
        throw new RideError(
          "RIDE_LIFT_RESPONSE_NOT_FOUND",
          liftMessage("RIDE_LIFT_RESPONSE_NOT_FOUND"),
        );
      // A responder who lost visibility since replying cannot be accepted.
      await this.assertVisibleToResponder(response.responderUserId, gate);
    }
    const result = await this.repository.resolveForOwner({
      rideRequestId,
      ownerUserId,
      responseId,
      action,
      now,
    });
    if (!result.ok) throw new RideError(result.code, liftMessage(result.code));
    return toResponderView(result.response);
  }

  private async requireGate(rideRequestId: string): Promise<RideLiftRequestGate> {
    const gate = await this.repository.findRequestGate(rideRequestId);
    if (!gate) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
    return gate;
  }

  private assertOwner(gate: RideLiftRequestGate, ownerUserId: string): void {
    if (gate.requesterUserId !== ownerUserId) {
      throw new RideError("RIDE_REQUEST_MANAGE_FORBIDDEN", "Ride request owner access required");
    }
  }

  private assertOpen(gate: RideLiftRequestGate, now: Date): void {
    if (gate.status !== "OPEN" || gate.expiresAt <= now) {
      throw new RideError("RIDE_REQUEST_NOT_MUTABLE", "This Ride request is no longer open");
    }
  }

  private async assertVisibleToResponder(
    viewerUserId: string,
    gate: RideLiftRequestGate,
  ): Promise<void> {
    if (gate.audienceScope === "GLOBAL") return;
    const visible =
      gate.audienceScope === "COMMUNITY"
        ? await this.sharedActiveMembership(
            viewerUserId,
            gate.requesterUserId,
            gate.communityIds,
            (userId, ids) => this.repository.activeCommunityIds(userId, ids),
          )
        : await this.sharedActiveMembership(
            viewerUserId,
            gate.requesterUserId,
            gate.athletesCommunityIds,
            (userId, ids) => this.repository.activeAthletesCommunityIds(userId, ids),
          );
    if (!visible) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");
  }

  /** True when viewer and requester are both active in at least one targeted community. */
  private async sharedActiveMembership(
    viewerUserId: string,
    requesterUserId: string,
    targetIds: readonly string[],
    activeIdsFor: (userId: string, ids: readonly string[]) => Promise<string[]>,
  ): Promise<boolean> {
    if (targetIds.length === 0) return false;
    const viewerIds = await activeIdsFor(viewerUserId, targetIds);
    if (viewerIds.length === 0) return false;
    const shared = await activeIdsFor(requesterUserId, viewerIds);
    return shared.length > 0;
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
    default:
      return "Lift response could not be changed";
  }
}
