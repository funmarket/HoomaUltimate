import type {
  PitchAvailableSlot,
  PitchBookingPaymentMethod,
  PitchRentalQuote,
} from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";

const PAYMENT_OPTIONS = [
  { value: "CASH", label: "Cash" },
  { value: "PAY_BY_PHONE", label: "Payment by phone" },
] as const;

export function PitchReservationConfirmation({
  slot,
  quote,
  paymentMethod = "CASH",
  onPaymentMethodChange,
  onConfirm,
  onCancel,
  confirming,
  calendarOrigin = false,
}: {
  readonly slot: PitchAvailableSlot;
  readonly quote: PitchRentalQuote;
  readonly paymentMethod?: PitchBookingPaymentMethod;
  readonly onPaymentMethodChange?: (paymentMethod: PitchBookingPaymentMethod) => void;
  readonly onConfirm: (paymentMethod?: PitchBookingPaymentMethod) => void;
  readonly onCancel: () => void;
  readonly confirming: boolean;
  readonly calendarOrigin?: boolean;
}) {
  const paymentName = useId();
  const free = quote.amountMinor === 0;
  const date = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone: quote.timeZone,
  }).format(new Date(quote.startsAt));
  const total = `${formatPitchHourlyRate(quote.amountMinor, quote.currency)} ${quote.currency}`;

  if (calendarOrigin) {
    return (
      <section className="pitch-calendar-confirm" aria-labelledby="pitch-reservation-heading">
        <h2 id="pitch-reservation-heading">Confirm this field reservation</h2>
        <dl className="pitch-calendar-confirm__summary">
          <div>
            <dt>Venue</dt>
            <dd>{slot.place.name}</dd>
          </div>
          <div>
            <dt>Field</dt>
            <dd>{slot.resourceName}</dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>{date}</dd>
          </div>
          <div>
            <dt>Time at venue</dt>
            <dd>
              {slot.localStart}–{slot.localEnd} · {quote.durationMinutes} min
            </dd>
          </div>
          <div className="pitch-calendar-confirm__total">
            <dt>Server total</dt>
            <dd>{total}</dd>
          </div>
        </dl>
        {!free ? (
          <fieldset className="pitch-calendar-confirm__payment" disabled={confirming}>
            <legend>Payment arrangement</legend>
            <div className="pitch-calendar-confirm__methods">
              {PAYMENT_OPTIONS.map(({ value, label }) => (
                <label key={value} data-selected={paymentMethod === value}>
                  <input
                    type="radio"
                    name={paymentName}
                    value={value}
                    checked={paymentMethod === value}
                    onChange={() => onPaymentMethodChange?.(value)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <small>Pay the venue owner directly. HOOMA does not process this payment.</small>
          </fieldset>
        ) : null}
        <button
          className="hooma-outline-control hooma-outline-control--primary pitch-booking-step__primary"
          type="button"
          disabled={confirming}
          onClick={() => onConfirm(free ? undefined : paymentMethod)}
        >
          {confirming ? "Reserving…" : free ? "Confirm free reservation" : "Confirm reservation"}
        </button>
        <button
          className="hooma-outline-control pitch-booking-step__text-action"
          type="button"
          onClick={onCancel}
        >
          Choose another time
        </button>
      </section>
    );
  }

  return (
    <section
      className="panel pitch-reservation-confirmation"
      aria-labelledby="pitch-reservation-heading"
    >
      <div>
        <p className="pitch-availability-card__eyebrow">SERVER QUOTE</p>
        <h2 id="pitch-reservation-heading">Confirm this field reservation</h2>
        <p>
          {slot.place.name} · {slot.resourceName} · {date} · {slot.localStart}–{slot.localEnd} (
          {quote.timeZone})
        </p>
        <p>
          Total for {quote.durationMinutes} minutes: {total}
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
              {PAYMENT_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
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
import { useId } from "react";
