const CASH_CONFIRMATION_WINDOW_MS = 24 * 60 * 60 * 1000;

export type PitchCashBookingPolicyDecision =
  | { readonly kind: "ONLINE_CASH"; readonly confirmationDeadlineAt: Date }
  | { readonly kind: "DIRECT_CONFIRMATION"; readonly confirmationDeadlineAt: null };

/**
 * Cash-only policy seam. The cutoff is elapsed time, independent of country and DST.
 * Payment selection remains owned by the future canonical Payments boundary.
 */
export function resolvePitchCashBookingPolicy(
  now: Date,
  startsAt: Date,
): PitchCashBookingPolicyDecision {
  if (!Number.isFinite(now.getTime()) || !Number.isFinite(startsAt.getTime())) {
    throw new RangeError("Pitch Cash policy requires valid instants");
  }
  if (startsAt.getTime() - now.getTime() < CASH_CONFIRMATION_WINDOW_MS) {
    return { kind: "DIRECT_CONFIRMATION", confirmationDeadlineAt: null };
  }
  return {
    kind: "ONLINE_CASH",
    confirmationDeadlineAt: new Date(startsAt.getTime() - CASH_CONFIRMATION_WINDOW_MS),
  };
}
