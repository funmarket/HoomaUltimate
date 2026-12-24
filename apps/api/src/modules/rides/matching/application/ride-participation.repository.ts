import type {
  RideMineListQuery,
  RideParticipation,
  RideParticipationForPassengerList,
  RideParticipationRequestInput,
  RideParticipationStatus,
} from "@hooma/contracts/rides";

export interface RideParticipationRepository {
  listForPassenger(
    passengerUserId: string,
    input: RideMineListQuery,
  ): Promise<RideParticipationForPassengerList>;
  getForPassenger(rideOfferId: string, passengerUserId: string): Promise<RideParticipation | null>;
  requestParticipation(
    rideOfferId: string,
    passengerUserId: string,
    input: RideParticipationRequestInput,
  ): Promise<RideParticipation | null>;
  updateParticipationStatus(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly actorUserId: string;
    readonly status: RideParticipationStatus;
  }): Promise<RideParticipation | null>;
  setPickupConfirmation(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly actorUserId: string;
    readonly confirmed: boolean;
  }): Promise<RideParticipation | null>;
}
