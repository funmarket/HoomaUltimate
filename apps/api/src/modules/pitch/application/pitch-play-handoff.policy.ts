type PitchPlayHandoffBooking = {
  readonly status: "ACTIVE" | "CANCELLED" | "COMPLETED";
  readonly startsAt: Date;
  readonly confirmedAt: Date | null;
  readonly quotedPriceMinor: number;
  readonly paymentStatus: "NOT_REQUIRED" | "UNPAID" | "PAID";
};

export function canFindPlayersFromPitchBooking(
  booking: PitchPlayHandoffBooking,
  viewerRole: "CUSTOMER" | "OWNER",
  now: Date,
): boolean {
  if (viewerRole !== "CUSTOMER" || booking.status !== "ACTIVE" || booking.startsAt <= now) {
    return false;
  }
  if (booking.confirmedAt === null) {
    return false;
  }
  if (booking.quotedPriceMinor === 0) return booking.paymentStatus === "NOT_REQUIRED";
  return booking.quotedPriceMinor > 0 && booking.paymentStatus === "PAID";
}
