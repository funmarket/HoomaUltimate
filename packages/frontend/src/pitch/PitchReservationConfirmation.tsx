import type {
  PitchAvailableSlot,
  PitchBookingPaymentMethod,
  PitchRentalQuote,
} from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";

export function PitchReservationConfirmation({
  slot,
  quote,
  paymentMethod = "CASH",
  onPaymentMethodChange,
  onConfirm,
  onCancel,
  confirming,
}: {
  readonly slot: PitchAvailableSlot;
  readonly quote: PitchRentalQuote;
  readonly paymentMethod?: PitchBookingPaymentMethod;
  readonly onPaymentMethodChange?: (paymentMethod: PitchBookingPaymentMethod) => void;
  readonly onConfirm: (paymentMethod?: PitchBookingPaymentMethod) => void;
  readonly onCancel: () => void;
  readonly confirming: boolean;
}) {
  const free = quote.amountMinor === 0;
  return (
    <section
      className="panel pitch-reservation-confirmation"
      aria-labelledby="pitch-reservation-heading"
    >
      <div>
        <p className="pitch-availability-card__eyebrow">SERVER QUOTE</p>
        <h2 id="pitch-reservation-heading">Confirm this field reservation</h2>
        <p>
          {slot.place.name} · {slot.resourceName} ·{" "}
          {new Intl.DateTimeFormat(undefined, {
            dateStyle: "medium",
            timeZone: quote.timeZone,
          }).format(new Date(quote.startsAt))}{" "}
          · {slot.localStart}–{slot.localEnd} ({quote.timeZone})
        </p>
        <p>
          Total for {quote.durationMinutes} minutes:{" "}
          {formatPitchHourlyRate(quote.amountMinor, quote.currency)} {quote.currency}
        </p>
      </div>
      <div className="pitch-reservation-confirmation__actions">
        {!free ? (
          <label className="pitch-reservation-confirmation__method">
            Payment arrangement
            <select
              aria-label="Payment arrangement"
              value={paymentMethod}
              onChange={(event) =>
                onPaymentMethodChange?.(event.currentTarget.value as PitchBookingPaymentMethod)
              }
            >
              <option value="CASH">Cash</option>
              <option value="PAY_BY_PHONE">Payment by phone</option>
            </select>
            <small>Pay the venue owner directly. HOOMA does not process this payment.</small>
          </label>
        ) : null}
        <button
          type="button"
          onClick={() => onConfirm(free ? undefined : paymentMethod)}
          disabled={confirming}
        >
          {confirming
            ? "Reserving…"
            : free
              ? "Confirm free reservation"
              : `Reserve with ${paymentMethod === "CASH" ? "Cash" : "payment by phone"}`}
        </button>
        <a href={`/pitch/${encodeURIComponent(slot.place.id)}`}>View venue details</a>
        <button className="pitch-reservation-confirmation__cancel" type="button" onClick={onCancel}>
          Choose another time
        </button>
      </div>
    </section>
  );
}
