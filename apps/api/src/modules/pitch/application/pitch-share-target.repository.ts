import type {
  PitchBoardBookingCard,
  PitchBoardTargetType,
  PitchGroupBookingCard,
  PitchProposalRsvpStatus,
  PitchShareTarget,
  PitchShareTargetType,
} from "@hooma/contracts/pitch";

export interface PitchShareTargetBooking {
  readonly bookedByUserId: string;
  readonly status: "ACTIVE" | "CANCELLED" | "COMPLETED";
}

/** Facts of a reservation turned into a Calendar entry; never phone, price or payment. */
export interface PitchProposalFacts {
  readonly placeName: string;
  readonly address: string;
  readonly city: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly fieldName: string;
  readonly format: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly timezone: string | null;
}

/**
 * Pitch-owned port answered by the Athletes Calendar owner at bootstrap: creates a Calendar entry
 * as the Founder. Pitch never writes Athletes persistence.
 */
export interface PitchAthletesCalendar {
  createEntry(
    userId: string,
    athletesId: string,
    facts: PitchProposalFacts,
  ): Promise<{ readonly entryId: string }>;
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
  /** Athletes proposal answer; PROMOTED once the Founder moved it to the Calendar. */
  setProposalRsvp(input: {
    readonly cardId: string;
    readonly athletesId: string;
    readonly userId: string;
    readonly status: PitchProposalRsvpStatus;
    readonly now: Date;
  }): Promise<"SET" | "NOT_FOUND" | "PROMOTED">;
  /**
   * Runs `createEntry` for a live Athletes proposal under a per-card lock and records the entry id;
   * already promoted proposals return their entry without creating another.
   */
  promoteProposal(input: {
    readonly cardId: string;
    readonly athletesId: string;
    readonly now: Date;
    readonly createEntry: (facts: PitchProposalFacts) => Promise<string>;
  }): Promise<{ readonly kind: "PROMOTED" | "ALREADY"; readonly entryId: string } | null>;
  /** Live, upcoming reservations shared with one group, pinned first then soonest. */
  listCards(
    targetType: PitchShareTargetType,
    targetId: string,
    now: Date,
    limit: number,
    viewerUserId: string,
    canPromote: boolean,
  ): Promise<PitchGroupBookingCard[]>;
  listBoardCards(
    targetType: PitchBoardTargetType,
    targetId: string,
    now: Date,
    limit: number,
    viewerUserId: string,
    canPromote: boolean,
  ): Promise<Array<{ bookingKey: string; card: PitchBoardBookingCard }>>;
}

/**
 * Pitch-owned port answered by the group domains at bootstrap: is this user a current member of the
 * Community, Team or Athletes group? Pitch reads no foreign persistence.
 */
export interface PitchShareTargetMembership {
  isMember(userId: string, targetType: PitchShareTargetType, targetId: string): Promise<boolean>;
  /** May this user pin cards on that group page? Only Team pages have pins. */
  canPin(userId: string, targetType: PitchShareTargetType, targetId: string): Promise<boolean>;
  /** May this user promote Athletes proposals to the Calendar (the Founder)? */
  canPromote(userId: string, athletesId: string): Promise<boolean>;
}
