import { usePitchText } from "./use-pitch-text";
import { useMemo, useState } from "react";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { pitchTelHref } from "./pitch-booking-labels";

type Step = "cancel" | "noShow" | "withdraw" | null;

const OWNER_CANCEL_REASONS = [
  { value: "NO_PAYMENT", label: "noPaymentReceived" },
  { value: "CUSTOMER_UNREACHABLE", label: "customerUnreachable" },
  { value: "OTHER", label: "anotherReason" },
] as const;

/**
 * Lifecycle actions the server allows the viewer to take on a reservation: call, confirm, cancel
 * and record a no-show. Every irreversible action asks for an explicit second tap that states its
 * consequence. The caller refreshes whatever it shows through `onChanged`.
 */
export function PitchBookingActions({
  booking,
  onChanged,
}: {
  readonly booking: PitchBookingReadItem;
  readonly onChanged: () => void;
}) {
  const { t } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [step, setStep] = useState<Step>(null);
  const [reason, setReason] = useState<string>(OWNER_CANCEL_REASONS[0].value);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const owner = booking.viewerRole === "OWNER";
  const canConfirm = booking.allowedActions.includes("CONFIRM_BOOKING");
  const canCancel = booking.allowedActions.includes("CANCEL_BOOKING");
  const canNoShow = booking.allowedActions.includes("MARK_NO_SHOW");
  const canWithdraw = booking.allowedActions.includes("WITHDRAW_NO_SHOW");
  const phone = owner ? booking.callbackPhone : booking.place.phone;
  const callable = booking.status === "ACTIVE" && phone;
  if (!canConfirm && !canCancel && !canNoShow && !canWithdraw && !callable) return null;

  async function run(work: () => Promise<unknown>, fallback: string) {
    setSubmitting(true);
    setError("");
    try {
      await work();
      setStep(null);
      onChanged();
    } catch (failure) {
      setError(protectedError(failure, fallback));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="pitch-booking-actions">
      {callable ? (
        <a className="pitch-booking-actions__call" href={pitchTelHref(phone)}>
          {owner ? t("callCustomer") : t("callVenue")} · {phone}
        </a>
      ) : null}
      {step === null ? (
        <div className="pitch-booking-actions__row">
          {canConfirm ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void run(() => api.confirmBooking(booking.id), "Unable to confirm")}
            >
              {submitting ? t("confirmingReservation") : t("confirmReservation")}
            </button>
          ) : null}
          {canNoShow ? (
            <button type="button" onClick={() => setStep("noShow")}>
              {t("recordNoShow")}
            </button>
          ) : null}
          {canWithdraw ? (
            <button type="button" onClick={() => setStep("withdraw")}>
              {t("withdrawCard")}
            </button>
          ) : null}
          {canCancel ? (
            <button type="button" onClick={() => setStep("cancel")}>
              {t("cancelReservation")}
            </button>
          ) : null}
        </div>
      ) : null}
      {step === "cancel" ? (
        <div
          className="pitch-booking-actions__confirm"
          role="group"
          aria-label={t("cancelReservation")}
        >
          <p>
            {owner
              ? "The customer is told, and this time goes back on the Pitch page."
              : "This time goes back on the Pitch page. Any refund is between you and the venue; HOOMA does not handle payments."}
          </p>
          {owner ? (
            <label>
              {t("reasonLabel")}
              <select value={reason} onChange={(event) => setReason(event.target.value)}>
                {OWNER_CANCEL_REASONS.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {t(choice.label)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="pitch-booking-actions__row">
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                void run(
                  () => api.cancelBooking(booking.id, owner ? { reason } : {}),
                  "Unable to cancel this reservation",
                )
              }
            >
              {submitting ? t("savingPitch") : t("cancelYes")}
            </button>
            <button type="button" disabled={submitting} onClick={() => setStep(null)}>
              {t("keepReservation")}
            </button>
          </div>
        </div>
      ) : null}
      {step === "noShow" ? (
        <div className="pitch-booking-actions__confirm" role="group" aria-label={t("recordNoShow")}>
          <p>
            The customer did not come. They get a private Previous No Show warning for 28 days. It
            never blocks them from booking and is not shown publicly.
          </p>
          <div className="pitch-booking-actions__row">
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                void run(() => api.markNoShow(booking.id), "Unable to record the no-show")
              }
            >
              {submitting ? t("savingPitch") : t("recordNoShow")}
            </button>
            <button type="button" disabled={submitting} onClick={() => setStep(null)}>
              {t("notNow")}
            </button>
          </div>
        </div>
      ) : null}
      {step === "withdraw" ? (
        <div className="pitch-booking-actions__confirm" role="group" aria-label={t("withdrawCard")}>
          <p>
            The customer’s Previous No Show warning is removed. Use this if the no-show was recorded
            by mistake. It cannot be recorded again for this reservation.
          </p>
          <div className="pitch-booking-actions__row">
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                void run(() => api.withdrawNoShow(booking.id), "Unable to withdraw the warning")
              }
            >
              {submitting ? t("savingPitch") : t("withdrawWarning")}
            </button>
            <button type="button" disabled={submitting} onClick={() => setStep(null)}>
              {t("keepWarning")}
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
