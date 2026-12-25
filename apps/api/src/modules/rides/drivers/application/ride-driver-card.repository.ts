import type { RideDriverCardContext, RideDriverReportCategory } from "@hooma/contracts/rides";

export interface RideDriverCardPhotoRecord {
  readonly slot: "FRONT" | "REAR" | "LEFT" | "RIGHT" | "FACE";
  readonly mediaId: string;
  /** An App Admin's copy; otherwise the driver's own registration photo. */
  readonly approved: boolean;
}

/** The card itself, whoever looks at it. */
export interface RideDriverCardContent {
  readonly driverUserId: string;
  readonly registrationComplete: boolean;
  readonly displayPolicyAccepted: boolean;
  readonly registrationPlate: string | null;
  readonly vehicle: {
    readonly source: "OFFER_SNAPSHOT" | "REGISTERED" | "UNAVAILABLE";
    readonly make: string | null;
    readonly model: string | null;
    readonly year: number | null;
    readonly color: string | null;
  };
  readonly displayPhotos: readonly RideDriverCardPhotoRecord[];
}

/** The card as the passenger of one Ride sees it. */
export interface RideDriverCardRecord extends RideDriverCardContent {
  readonly context: RideDriverCardContext;
  readonly completedCommitment: boolean;
  readonly canWhistle: boolean;
  readonly hasReported: boolean;
}

export interface RideDriverCardStatistics {
  readonly completedRides: number;
  readonly completionRate: number | null;
  readonly confirmedReturningPassengers: number | null;
}

export interface RideDriverAdminReportRecord {
  readonly id: string;
  readonly reporterUserId: string;
  readonly driverUserId: string;
  readonly category: RideDriverReportCategory;
  readonly description: string;
  readonly createdAt: Date;
  readonly context: {
    readonly type: "OFFER_PARTICIPATION" | "REQUEST_RESPONSE";
    readonly id: string;
    readonly rideLabel: string;
  };
}

export interface RideDriverDisplayReviewRecord {
  readonly userId: string;
  readonly registrationPlate: string;
  readonly reviewRevision: string;
  readonly registrationCountry: string;
  readonly vehicle: {
    readonly make: string;
    readonly model: string;
    readonly year: number;
    readonly color: string;
  };
  readonly evidence: readonly {
    readonly slot: "FRONT" | "REAR" | "LEFT" | "RIGHT" | "PLATE" | "FACE";
    readonly approved: boolean;
  }[];
}

export interface RideDriverCardRepository {
  authorizedCard(
    viewerUserId: string,
    context: RideDriverCardContext,
  ): Promise<RideDriverCardRecord | null>;
  /** The finished card its driver agreed to show on their own page; null otherwise. */
  profileCard(driverUserId: string): Promise<RideDriverCardContent | null>;
  statistics(driverUserId: string): Promise<RideDriverCardStatistics>;
  submitReport(input: {
    readonly reporterUserId: string;
    readonly context: RideDriverCardContext;
    readonly category: RideDriverReportCategory;
    readonly description: string;
  }): Promise<"SUBMITTED" | "ALREADY_SUBMITTED" | null>;
  listPendingReports(
    cursor: string | null,
    limit: number,
  ): Promise<{
    readonly items: readonly RideDriverAdminReportRecord[];
    readonly nextCursor: string | null;
  }>;
  markReportReviewed(input: {
    readonly reviewerUserId: string;
    readonly reportId: string;
  }): Promise<boolean>;
  listDisplayReviewQueue(
    cursor: string | null,
    limit: number,
  ): Promise<{
    readonly items: readonly RideDriverDisplayReviewRecord[];
    readonly nextCursor: string | null;
  }>;
}
