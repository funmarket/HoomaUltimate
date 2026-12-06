export interface DiscoveryContextRecord {
  readonly communityId: string | null;
  readonly communityName: string | null;
  readonly city: string | null;
  readonly houma: string | null;
}

export interface DiscoveryEventRecord {
  readonly kind: "EVENT";
  readonly id: string;
  readonly type: "PLAY" | "WATCH";
  readonly title: string;
  readonly description: string | null;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly context: DiscoveryContextRecord;
}

export interface DiscoveryTeamGameRecord {
  readonly kind: "TEAM_GAME";
  readonly id: string;
  readonly scheduledAt: Date;
  readonly endsAt: Date | null;
  readonly homeTeamId: string;
  readonly homeTeamName: string;
  readonly awayTeamName: string;
  readonly context: DiscoveryContextRecord;
}

export interface DiscoveryGamerMatchRecord {
  readonly kind: "GAMER_MATCH_READY";
  readonly id: string;
  readonly respondedAt: Date;
  readonly gameSlug: string;
  readonly gameName: string;
  readonly challengerName: string;
  readonly challengedName: string;
  readonly challengerHandle: string;
  readonly challengedHandle: string;
}

/** A public Everyone-scoped Ride request, already filtered to OPEN and unexpired by the Ride owner. */
export interface DiscoveryRideRequestRecord {
  readonly kind: "RIDE_REQUEST";
  readonly id: string;
  readonly destinationTitle: string;
  readonly pickupAreaLabel: string;
  readonly passengerCount: number;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

export type DiscoveryRecord =
  | DiscoveryEventRecord
  | DiscoveryTeamGameRecord
  | DiscoveryGamerMatchRecord
  | DiscoveryRideRequestRecord;

/** Narrow consumer port: Discovery reads only public Everyone Ride requests, never Ride lifecycle or audiences. */
export interface DiscoveryRideRequestSource {
  listEveryoneRequests(input: { readonly limit: number }): Promise<DiscoveryRideRequestRecord[]>;
}

export interface DiscoveryRepository {
  listCurrent(input: {
    readonly now: Date;
    readonly lookaheadUntil: Date;
    readonly justStartedSince: Date;
    readonly gamerActiveSince: Date;
    readonly limit: number;
  }): Promise<DiscoveryRecord[]>;
}
