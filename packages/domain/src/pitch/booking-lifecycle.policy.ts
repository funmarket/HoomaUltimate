/**
 * Pitch reservation lifecycle (owner decision): a reservation holds its slot until the venue owner
 * cancels it or the customer cancels before start; nothing auto-releases a future game. The owner
 * confirms; confirmation is independent of payment. After the game ends a confirmed reservation
 * completes and an unconfirmed one closes as "venue never confirmed".
 */
export type PitchLifecycleBooking = {
  readonly status: "ACTIVE" | "CANCELLED" | "COMPLETED";
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly confirmedAt: Date | null;
  readonly noShowAt: Date | null;
};

export const PITCH_UNCONFIRMED_HOLD_LIMIT = 3;
export const PITCH_YELLOW_CARD_DAYS = 28;
export const PITCH_NO_SHOW_REPORT_DAYS = 7;
export const PITCH_VENUE_NEVER_CONFIRMED_REASON = "VENUE_NEVER_CONFIRMED";

function assertInstant(value: Date): void {
  if (!Number.isFinite(value.getTime()))
    throw new RangeError("Pitch lifecycle needs valid instants");
}

export function canConfirmPitchBooking(booking: PitchLifecycleBooking, now: Date): boolean {
  assertInstant(now);
  return (
    booking.status === "ACTIVE" &&
    booking.confirmedAt === null &&
    now.getTime() < booking.endsAt.getTime()
  );
}

export function canCancelPitchBooking(
  booking: PitchLifecycleBooking,
  role: "CUSTOMER" | "OWNER",
  now: Date,
): boolean {
  assertInstant(now);
  if (booking.status !== "ACTIVE") return false;
  const limit = role === "CUSTOMER" ? booking.startsAt : booking.endsAt;
  return now.getTime() < limit.getTime();
}

export function canMarkPitchBookingNoShow(booking: PitchLifecycleBooking, now: Date): boolean {
  assertInstant(now);
  // The worker completes a confirmed game as soon as it ends, so a no-show is reportable on a
  // completed reservation too, for a bounded window after the game.
  const windowEnd = booking.endsAt.getTime() + PITCH_NO_SHOW_REPORT_DAYS * 24 * 60 * 60 * 1000;
  return (
    (booking.status === "ACTIVE" || booking.status === "COMPLETED") &&
    booking.confirmedAt !== null &&
    booking.noShowAt === null &&
    now.getTime() >= booking.endsAt.getTime() &&
    now.getTime() < windowEnd
  );
}

export type PitchBookingClosure =
  | { readonly status: "COMPLETED" }
  | {
      readonly status: "CANCELLED";
      readonly cancelReason: typeof PITCH_VENUE_NEVER_CONFIRMED_REASON;
    };

export function pitchBookingClosureAfterEnd(
  booking: PitchLifecycleBooking,
  now: Date,
): PitchBookingClosure | null {
  assertInstant(now);
  if (booking.status !== "ACTIVE" || now.getTime() < booking.endsAt.getTime()) return null;
  return booking.confirmedAt === null
    ? { status: "CANCELLED", cancelReason: PITCH_VENUE_NEVER_CONFIRMED_REASON }
    : { status: "COMPLETED" };
}

export function pitchYellowCardExpiry(issuedAt: Date): Date {
  assertInstant(issuedAt);
  return new Date(issuedAt.getTime() + PITCH_YELLOW_CARD_DAYS * 24 * 60 * 60 * 1000);
}

export function isPitchYellowCardActive(expiresAt: Date, now: Date): boolean {
  assertInstant(now);
  return now.getTime() < expiresAt.getTime();
}
