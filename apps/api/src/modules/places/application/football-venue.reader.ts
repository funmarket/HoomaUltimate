export interface EligibleFootballVenue {
  readonly placeId: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly pitch: boolean;
  readonly stadium: boolean;
}

/** Places-owned facts only. No product selection, public listing or Ride transport. */
export interface FootballVenueReader {
  getEligible(placeId: string): Promise<EligibleFootballVenue | null>;
}

export interface CanonicalDestinationSummary {
  readonly placeId: string;
  readonly name: string;
  readonly city: string | null;
  readonly latitude: number;
  readonly longitude: number;
}

export interface CanonicalDestinationReader {
  listDestinations(input: {
    readonly footballOnly: boolean;
    readonly query?: string;
    readonly afterId?: string;
    readonly take: number;
  }): Promise<CanonicalDestinationSummary[]>;
}
