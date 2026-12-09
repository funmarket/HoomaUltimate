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
  /**
   * Pins a live card; idempotent. Returns LIMIT when the group already has `limit` live pins and
   * NOT_FOUND when the card is not a live card of that group.
   */
  pinCard(input: {
    readonly cardId: string;
    readonly targetType: PitchShareTargetType;
    readonly targetId: string;
    readonly now: Date;
    readonly limit: number;
  }): Promise<"PINNED" | "LIMIT" | "NOT_FOUND">;
  /** Idempotent. */
  unpinCard(cardId: string, targetType: PitchShareTargetType, targetId: string): Promise<void>;
  /** Live, upcoming reservations shared with one group, pinned first then soonest. */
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
  /** May this user pin cards on that group page? Only Team pages have pins. */
  canPin(userId: string, targetType: PitchShareTargetType, targetId: string): Promise<boolean>;
}
