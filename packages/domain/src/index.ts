export class DomainInvariantError extends Error {
  override readonly name = "DomainInvariantError";
}

const PITCH_CASH_RESERVATION_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isPitchCashBookingExpired(
  paymentMethod: "CASH" | "PAY_BY_PHONE" | null,
  paymentStatus: "NOT_REQUIRED" | "UNPAID" | "PAID",
  bookingStatus: "ACTIVE" | "CANCELLED" | "COMPLETED",
  startsAt: Date,
  now: Date,
): boolean {
  if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(now.getTime())) {
    throw new RangeError("Pitch Cash expiry requires valid instants");
  }
  return (
    paymentMethod === "CASH" &&
    paymentStatus === "UNPAID" &&
    bookingStatus === "ACTIVE" &&
    now.getTime() >= startsAt.getTime() - PITCH_CASH_RESERVATION_WINDOW_MS
  );
}
