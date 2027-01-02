import { usePitchText } from "./use-pitch-text";
import { useState } from "react";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";

type Props = {
  readonly booking: PitchBookingReadItem;
  readonly onConfirmed: () => void;
};

export function PitchPaymentReceiptAction({ booking, onConfirmed }: Props) {
  const { t } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = createPitchApi(transport);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  if (!booking.allowedActions.includes("MARK_PAID")) return null;

  async function confirm() {
    setSubmitting(true);
    setError("");
    try {
      await api.confirmPaymentReceipt(booking.id);
      onConfirmed();
    } catch (reason) {
      setError(protectedError(reason, "Unable to confirm payment receipt"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="pitch-payment-receipt-action">
      <button
        type="button"
        className="button button--secondary"
        disabled={submitting}
        onClick={() => void confirm()}
      >
        {submitting ? t("confirmingReservation") : t("confirmPaymentReceived")}
      </button>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
