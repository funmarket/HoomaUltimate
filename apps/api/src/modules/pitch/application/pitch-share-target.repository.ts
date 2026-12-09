import type {
  PitchGroupBookingCard,
  PitchShareTarget,
  PitchShareTargetType,
} from "@hooma/contracts/pitch";

export interface PitchShareTargetBooking {
  readonly bookedByUserId: string;
  readonly status: "ACTIVE" | "CANCELLED" | "COMPLETED";
}

export interface PitchShareTargetRepository {
  findBooking(bookingId: string): Promise<PitchShareTargetBooking | null>;
  /** Idempotent on (booking, group). */
  addTarget(input: {
    readonly bookingId: string;
    readonly userId: string;
    readonly target: PitchShareTarget;
  }): Promise<void>;
  /** Idempotent. */
  removeTarget(bookingId: string, target: PitchShareTarget): Promise<void>;
  listTargets(bookingId: string): Promise<PitchShareTarget[]>;
  /** Live, upcoming reservations shared with one group, soonest first. */
  listCards(
    targetType: PitchShareTargetType,
    targetId: string,
    now: Date,
    limit: number,
  ): Promise<PitchGroupBookingCard[]>;
}

/**
 * Pitch-owned port answered by the group domains at bootstrap: is this user a current member of the
 * Community, Team or Athletes group? Pitch reads no foreign persistence.
 */
export interface PitchShareTargetMembership {
  isMember(userId: string, targetType: PitchShareTargetType, targetId: string): Promise<boolean>;
}
