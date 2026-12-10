export type PitchShareState = "AWAITING_CONFIRMATION" | "CONFIRMED" | "CANCELLED" | "COMPLETED";

export interface PitchShareBookingFacts {
  readonly status: "ACTIVE" | "CANCELLED" | "COMPLETED";
  readonly confirmedAt: Date | null;
  readonly startsAt: Date;
}

/** The live state a recipient of a shared booking is allowed to see. */
export function pitchShareState(booking: PitchShareBookingFacts): PitchShareState {
  if (booking.status === "CANCELLED") return "CANCELLED";
  if (booking.status === "COMPLETED") return "COMPLETED";
  return booking.confirmedAt === null ? "AWAITING_CONFIRMATION" : "CONFIRMED";
}

/** Joining is offered only once the venue confirmed the time and it has not started. */
export function canJoinFromPitchShare(booking: PitchShareBookingFacts, now: Date): boolean {
  return pitchShareState(booking) === "CONFIRMED" && booking.startsAt.getTime() > now.getTime();
}

/** Only the customer who made a live reservation may share it. */
export function canCreatePitchBookingShare(
  booking: {
    readonly status: "ACTIVE" | "CANCELLED" | "COMPLETED";
    readonly bookedByUserId: string;
  },
  viewerUserId: string,
): boolean {
  return booking.status === "ACTIVE" && booking.bookedByUserId === viewerUserId;
}
