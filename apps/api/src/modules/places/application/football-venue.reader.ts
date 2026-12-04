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
