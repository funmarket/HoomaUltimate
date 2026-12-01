import type { PitchBookingRecoveryAttempt } from "./pitch-booking-attempt";

export function PitchBookingAttemptRecovery({
  attempts,
  pendingAttemptKey,
  onRetry,
}: {
  readonly attempts: readonly PitchBookingRecoveryAttempt[];
  readonly pendingAttemptKey: string | null;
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
          <button
            className="pitch-action pitch-action--active"
            type="button"
            disabled={pendingAttemptKey === attempt.idempotencyKey}
            onClick={() => onRetry(attempt)}
          >
            {pendingAttemptKey === attempt.idempotencyKey
              ? "Checking reservation…"
              : "Retry reservation"}
          </button>
        </div>
      ))}
    </section>
  );
}
