const PITCH_CASH_RESERVATION_WINDOW_MS = 24 * 60 * 60 * 1000;

export function pitchCashBookingDeadline(startsAt: Date): Date {
  if (!Number.isFinite(startsAt.getTime())) {
    throw new RangeError("Pitch Cash expiry requires a valid start instant");
  }
  return new Date(startsAt.getTime() - PITCH_CASH_RESERVATION_WINDOW_MS);
}

export function pitchCashBookingStartCutoff(now: Date): Date {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("Pitch Cash expiry requires a valid current instant");
  }
  return new Date(now.getTime() + PITCH_CASH_RESERVATION_WINDOW_MS);
}

export function isPitchCashBookingExpired(
  paymentMethod: "CASH" | "PAY_BY_PHONE" | null,
  paymentStatus: "NOT_REQUIRED" | "UNPAID" | "PAID",
  bookingStatus: "ACTIVE" | "CANCELLED" | "COMPLETED",
  startsAt: Date,
  now: Date,
): boolean {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("Pitch Cash expiry requires valid instants");
  }
  return (
    paymentMethod === "CASH" &&
    paymentStatus === "UNPAID" &&
    bookingStatus === "ACTIVE" &&
    now.getTime() >= pitchCashBookingDeadline(startsAt).getTime()
  );
}
