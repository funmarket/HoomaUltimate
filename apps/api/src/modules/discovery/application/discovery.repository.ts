import type { DiscoveryPublicVenue } from "@hooma/contracts/discovery";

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
  readonly publicVenue?: DiscoveryPublicVenue | null;
  readonly timeZone?: string | null;
  readonly coverUrl?: string | null;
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
  readonly publicVenue?: DiscoveryPublicVenue | null;
  readonly timeZone?: string | null;
}

export type DiscoveryRecord = DiscoveryEventRecord | DiscoveryTeamGameRecord;

export interface DiscoveryRepository {
  listCurrent(input: {
    readonly now: Date;
    readonly lookaheadUntil: Date;
    readonly justStartedSince: Date;
    readonly limit: number;
    readonly separateEventTypes?: boolean;
  }): Promise<DiscoveryRecord[]>;
}
