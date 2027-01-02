import { useEffect, useId } from "react";
import type {
  PitchBookingPaymentMethod,
  PitchCustomerStanding,
  PitchRentalQuote,
} from "@hooma/contracts/pitch";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import type { PitchReservationTarget } from "./pitch-reservation-target";
import { formatPitchHourlyRate } from "./pricing";
import { PitchYellowCardNotice } from "./PitchYellowCard";
import { PitchSheet } from "./PitchSheet";

const PAYMENT_CHOICES: readonly {
  readonly method: PitchBookingPaymentMethod;
  readonly label: string;
  readonly hint: string;
}[] = [
  { method: "CASH", label: "Cash", hint: "Pay the venue owner when you arrive." },
  {
    method: "PAY_BY_PHONE",
    label: "Payment by phone",
    hint: "Arrange payment with the venue by phone.",
  },
];

/**
 * Bottom sheet holding the whole reservation step on the page the customer is already on:
 * server price, payment arrangement and the final Reserve action.
 */
export function PitchReservationSheet({
  target,
  quote,
  placePhone,
  paymentMethod,
  onPaymentMethodChange,
  callbackPhone,
  onCallbackPhoneChange,
  noShowWarning,
  onConfirm,
  onClose,
  confirming,
  error,
  notice,
}: {
  readonly target: PitchReservationTarget;
  /** `null` while the current price is still being confirmed. */
  readonly quote: PitchRentalQuote | null;
  readonly placePhone: string | null;
  readonly paymentMethod: PitchBookingPaymentMethod;
  readonly onPaymentMethodChange: (paymentMethod: PitchBookingPaymentMethod) => void;
  readonly callbackPhone: string;
  readonly onCallbackPhoneChange: (phone: string) => void;
  readonly noShowWarning: PitchCustomerStanding["noShowWarning"];
  readonly onConfirm: (paymentMethod?: PitchBookingPaymentMethod) => void;
  readonly onClose: () => void;
  readonly confirming: boolean;
  readonly error: string;
  readonly notice: string;
}) {
  const phoneId = useId();
  const free = quote !== null && quote.amountMinor === 0;
  useDismissibleLayer(onClose);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <PitchSheet title={target.placeName} onClose={onClose} closeLabel="Close reservation">
      <div className="pitch-sheet-fields pitch-reservation">
        <p className="pitch-noticebox">
          {target.resourceName} · {target.localStart}–{target.localEnd}
          {quote ? ` (${quote.timeZone})` : ""}
          {quote ? (
            <strong>
              Total for {quote.durationMinutes} minutes:{" "}
              {free
                ? "Free"
                : `${formatPitchHourlyRate(quote.amountMinor, quote.currency)} ${quote.currency}`}
            </strong>
          ) : null}
        </p>

        {noShowWarning ? (
          <PitchYellowCardNotice expiresAt={noShowWarning.expiresAt} audience="CUSTOMER" />
        ) : null}

        {quote ? (
          <>
            {!free ? (
              <fieldset className="pitch-sheet-fields">
                <legend>Payment arrangement</legend>
                {PAYMENT_CHOICES.map((choice) => (
                  <label key={choice.method} className="pitch-row pitch-radio">
                    <input
                      type="radio"
                      name="pitch-payment-arrangement"
                      value={choice.method}
                      checked={paymentMethod === choice.method}
                      onChange={() => onPaymentMethodChange(choice.method)}
                    />
                    <span>
                      <strong>{choice.label}</strong>
                      <small>{choice.hint}</small>
                    </span>
                  </label>
                ))}
                {paymentMethod === "PAY_BY_PHONE" && placePhone ? (
                  <a className="pitch-btn" href={`tel:${placePhone.replace(/[^+\d]/g, "")}`}>
                    Call now · {placePhone}
                  </a>
                ) : null}
                <p className="pitch-note">
                  HOOMA does not process this payment. Your reservation shows as unpaid until the
                  venue owner confirms it.
                </p>
              </fieldset>
            ) : null}
          </>
        ) : error ? null : (
          <p className="pitch-note" role="status">
            Checking the current price…
          </p>
        )}

        {quote ? (
          <div className="pitch-sheet-fields">
            <label htmlFor={phoneId}>Your phone number</label>
            <input
              id={phoneId}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+216 20 123 456"
              value={callbackPhone}
              onChange={(event) => onCallbackPhoneChange(event.target.value)}
              aria-describedby={`${phoneId}-hint`}
              required
            />
            <small id={`${phoneId}-hint`}>
              The venue calls you on this number to confirm your reservation. It is shared only with
              the venue.
            </small>
          </div>
        ) : null}

        {notice ? (
          <p className="pitch-note" role="status">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="pitch-sheet-fields">
          {quote ? (
            <button
              type="button"
              className="pitch-btn pitch-btn--primary"
              onClick={() => onConfirm(free ? undefined : paymentMethod)}
              disabled={confirming}
            >
              {confirming
                ? "Reserving…"
                : free
                  ? "Confirm free reservation"
                  : `Reserve with ${paymentMethod === "CASH" ? "Cash" : "payment by phone"}`}
            </button>
          ) : null}
          <button type="button" className="pitch-btn" onClick={onClose}>
            Choose another time
          </button>
        </div>
      </div>
    </PitchSheet>
  );
}
