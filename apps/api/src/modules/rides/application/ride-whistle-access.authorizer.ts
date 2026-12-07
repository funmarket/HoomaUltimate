export interface RideWhistleAuthorization {
  readonly ownerUserId: string;
}

export interface RideWhistleAccessAuthorizer {
  requireWhistleRead(
    viewerUserId: string,
    rideRequestId: string,
  ): Promise<RideWhistleAuthorization>;

  requireWhistlePost(actorUserId: string, rideRequestId: string): Promise<RideWhistleAuthorization>;

  /** Private Whistle of one accepted Offer participation: its driver and accepted passenger only. */
  requireParticipationWhistle(viewerUserId: string, participationId: string): Promise<void>;
}
