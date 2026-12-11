export interface OwnedVenueSummary {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly websiteUrl: string | null;
}

/** Places owns verified ownership and capability eligibility; consumers receive only public venue fields. */
export interface VerifiedOwnedPlacesReader {
  listApprovedPitches(
    userId: string,
    after?: string,
  ): Promise<{
    readonly places: readonly OwnedVenueSummary[];
    readonly nextCursor: string | null;
  }>;
}
