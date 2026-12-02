import { useState } from "react";
import type { PitchBookingPaymentMethod, PitchRentalQuote } from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";
import type { PitchBookingRecoveryAttempt } from "./pitch-booking-attempt";

export function PitchBookingAttemptRecovery({
  attempts,
  pendingAttemptKey,
  changedQuotes,
  onRetry,
}: {
  readonly attempts: readonly PitchBookingRecoveryAttempt[];
  readonly pendingAttemptKey: string | null;
  readonly changedQuotes: Readonly<Record<string, PitchRentalQuote>>;
  readonly onRetry: (
    attempt: PitchBookingRecoveryAttempt,
    paymentMethod?: PitchBookingPaymentMethod,
  ) => void;
}) {
  const [selectedPaymentMethods, setSelectedPaymentMethods] = useState<
    Readonly<Record<string, PitchBookingPaymentMethod>>
  >({});
  if (!attempts.length) return null;

  return (
    <section className="panel" aria-labelledby="pitch-booking-recovery-title">
      <p className="pitch-detail-hero__eyebrow">RESERVATION STATUS</p>
      <h2 id="pitch-booking-recovery-title">A reservation may have been submitted</h2>
      <p className="muted">
        Retry the same request. HOOMA will return your existing reservation if it was saved, using
        the same account-scoped request key.
      </p>
      {attempts.map((attempt) => {
        const quote = changedQuotes[attempt.idempotencyKey];
        const requiresPaymentMethod = Boolean(
          quote && quote.amountMinor > 0 && !attempt.input.paymentMethod,
        );
        const selectedPaymentMethod = selectedPaymentMethods[attempt.idempotencyKey];

        return (
          <div key={attempt.idempotencyKey}>
            <p>
              {attempt.input.startsAt} · {attempt.input.durationMinutes} minutes
            </p>
            {quote ? (
              <p className="muted" role="status">
                The price changed. Updated server total for {quote.durationMinutes} minutes:{" "}
                {formatPitchHourlyRate(quote.amountMinor, quote.currency)} {quote.currency}. Review
                and confirm to submit a new reservation attempt.
              </p>
            ) : null}
            {requiresPaymentMethod ? (
              <label className="pitch-reservation-confirmation__method">
                Payment arrangement
                <select
                  aria-label="Payment arrangement"
                  value={selectedPaymentMethod ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value as PitchBookingPaymentMethod | "";
                    setSelectedPaymentMethods((current) => {
                      const next = { ...current };
                      if (value) next[attempt.idempotencyKey] = value;
                      else delete next[attempt.idempotencyKey];
                      return next;
                    });
                  }}
                >
                  <option value="">Choose a payment arrangement</option>
                  <option value="CASH">Cash</option>
                  <option value="PAY_BY_PHONE">Payment by phone</option>
                </select>
                <small>Pay the venue owner directly. HOOMA does not process this payment.</small>
              </label>
            ) : null}
            <button
              className="pitch-action pitch-action--active"
              type="button"
              disabled={
                pendingAttemptKey === attempt.idempotencyKey ||
                (requiresPaymentMethod && !selectedPaymentMethod)
              }
              onClick={() => onRetry(attempt, selectedPaymentMethod)}
            >
              {pendingAttemptKey === attempt.idempotencyKey
                ? "Checking reservation…"
                : quote
                  ? "Confirm updated price"
                  : "Retry reservation"}
            </button>
          </div>
        );
      })}
    </section>
  );
}
