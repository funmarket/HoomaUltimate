import type { PitchBookingRecoveryAttempt } from "./pitch-booking-attempt";
import type { PitchRentalQuote } from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";

export function PitchBookingAttemptRecovery({
  attempts,
  pendingAttemptKey,
  changedQuotes,
  onRetry,
}: {
  readonly attempts: readonly PitchBookingRecoveryAttempt[];
  readonly pendingAttemptKey: string | null;
  readonly changedQuotes: Readonly<Record<string, PitchRentalQuote>>;
  readonly onRetry: (attempt: PitchBookingRecoveryAttempt) => void;
}) {
  if (!attempts.length) return null;

  return (
    <section className="panel" aria-labelledby="pitch-booking-recovery-title">
      <p className="pitch-detail-hero__eyebrow">RESERVATION STATUS</p>
      <h2 id="pitch-booking-recovery-title">A reservation may have been submitted</h2>
      <p className="muted">
        Retry the same request. HOOMA will return your existing reservation if it was saved, using
        the same account-scoped request key.
      </p>
      {attempts.map((attempt) => (
        <div key={attempt.idempotencyKey}>
          <p>
            {attempt.input.startsAt} · {attempt.input.durationMinutes} minutes
          </p>
          {changedQuotes[attempt.idempotencyKey] ? (
            <p className="muted" role="status">
              The price changed. Updated server total for{" "}
              {changedQuotes[attempt.idempotencyKey]!.durationMinutes} minutes:{" "}
              {formatPitchHourlyRate(
                changedQuotes[attempt.idempotencyKey]!.amountMinor,
                changedQuotes[attempt.idempotencyKey]!.currency,
              )}{" "}
              {changedQuotes[attempt.idempotencyKey]!.currency}. Review and confirm to submit a new
              reservation attempt.
            </p>
          ) : null}
          <button
            className="pitch-action pitch-action--active"
            type="button"
            disabled={pendingAttemptKey === attempt.idempotencyKey}
            onClick={() => onRetry(attempt)}
          >
            {pendingAttemptKey === attempt.idempotencyKey
              ? "Checking reservation…"
              : changedQuotes[attempt.idempotencyKey]
                ? "Confirm updated price"
                : "Retry reservation"}
          </button>
        </div>
      ))}
    </section>
  );
}
