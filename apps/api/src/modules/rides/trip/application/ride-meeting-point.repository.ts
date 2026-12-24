import type { RideMeetingPoint, RideMeetingPointInput } from "@hooma/contracts/rides";

export interface RideMeetingPointRepository {
  upsertForParticipation(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly driverUserId: string;
    readonly meetingPoint: RideMeetingPointInput;
  }): Promise<RideMeetingPoint | null>;
  getForAuthorizedViewer(input: {
    readonly participationId: string;
    readonly viewerUserId: string;
  }): Promise<RideMeetingPoint | null>;
  /** The driver or accepted passenger of a live accepted participation; nobody else. */
  canUseParticipationCoordination(input: {
    readonly participationId: string;
    readonly viewerUserId: string;
  }): Promise<boolean>;
}
