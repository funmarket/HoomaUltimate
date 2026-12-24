/** Consumer-specific port. Ride supplies the canonical implementation at composition time. */
export interface RideNotificationEligibility {
  resolveLiveSelectedCounterpart(
    responseId: string,
    actorUserId: string,
  ): Promise<{ rideRequestId: string; counterpartUserId: string } | null>;
}
