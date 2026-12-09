import { useEffect, useId, useRef } from "react";
import type {
  PitchBookingPaymentMethod,
  PitchCustomerStanding,
  PitchRentalQuote,
} from "@hooma/contracts/pitch";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import type { PitchReservationTarget } from "./pitch-reservation-target";
import { formatPitchHourlyRate } from "./pricing";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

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
 * Bottom-sheet card holding the whole reservation step on the page the customer is already on:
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
  const headingId = useId();
  const phoneId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const free = quote !== null && quote.amountMinor === 0;
  useDismissibleLayer(onClose);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheetRef.current?.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="pitch-reservation-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="pitch-reservation-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        onKeyDown={handleKeyDown}
      >
        <header className="pitch-reservation-sheet__header">
          <div>
            <p className="pitch-reservation-sheet__eyebrow">SCORE UR SPOT</p>
            <h2 id={headingId} tabIndex={-1} data-initial-focus>
              {target.placeName}
            </h2>
            <p className="pitch-reservation-sheet__when">
              {target.resourceName} · {target.localStart}–{target.localEnd}
              {quote ? ` (${quote.timeZone})` : ""}
            </p>
          </div>
          <button
            type="button"
            className="pitch-reservation-sheet__close"
            aria-label="Close reservation"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        {noShowWarning ? (
          <p className="pitch-reservation-sheet__warning" role="status">
            <strong>Previous No Show</strong>
            <span>
              This warning ends on{" "}
              {new Date(noShowWarning.expiresAt).toLocaleDateString(undefined, {
                dateStyle: "medium",
              })}{" "}
              if you do not get another one.
            </span>
          </p>
        ) : null}

        {quote ? (
          <>
            <p className="pitch-reservation-sheet__total">
              <span>Total for {quote.durationMinutes} minutes</span>
              <strong>
                {free
                  ? "Free"
                  : `${formatPitchHourlyRate(quote.amountMinor, quote.currency)} ${quote.currency}`}
              </strong>
            </p>
            {!free ? (
              <fieldset className="pitch-reservation-sheet__payment">
                <legend>Payment arrangement</legend>
                {PAYMENT_CHOICES.map((choice) => (
                  <label
                    key={choice.method}
                    className={
                      paymentMethod === choice.method
                        ? "pitch-reservation-sheet__choice is-selected"
                        : "pitch-reservation-sheet__choice"
                    }
                  >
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
                  <a
                    className="pitch-reservation-sheet__call"
                    href={`tel:${placePhone.replace(/[^+\d]/g, "")}`}
                  >
                    Call now · {placePhone}
                  </a>
                ) : null}
                <p className="pitch-reservation-sheet__note">
                  HOOMA does not process this payment. Your reservation shows as unpaid until the
                  venue owner confirms it.
                </p>
              </fieldset>
            ) : null}
          </>
        ) : error ? null : (
          <p className="muted" role="status">
            Checking the current price…
          </p>
        )}

        {quote ? (
          <div className="pitch-reservation-sheet__phone">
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
          <p className="pitch-reservation-sheet__notice" role="status">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="pitch-reservation-sheet__actions">
          {quote ? (
            <button
              type="button"
              className="pitch-reservation-sheet__confirm"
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
          <button type="button" className="pitch-reservation-sheet__cancel" onClick={onClose}>
            Choose another time
          </button>
        </div>
      </div>
    </div>
  );
}
