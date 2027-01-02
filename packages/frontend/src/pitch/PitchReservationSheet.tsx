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
import { usePitchText } from "./use-pitch-text";
import { pitchReservationTimeLabel } from "./pitch-booking-labels";

const PAYMENT_CHOICES: readonly {
  readonly method: PitchBookingPaymentMethod;
  readonly label: Parameters<ReturnType<typeof usePitchText>["t"]>[0];
  readonly hint: Parameters<ReturnType<typeof usePitchText>["t"]>[0];
}[] = [
  { method: "CASH", label: "cashPayment", hint: "cashPaymentHint" },
  {
    method: "PAY_BY_PHONE",
    label: "phonePayment",
    hint: "phonePaymentHint",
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
  onDurationChange,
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
  readonly onDurationChange?: (minutes: number) => void;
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
  const { t, language } = usePitchText();
  const phoneId = useId();
  const slot = target.slotDurationMinutes ?? target.durationMinutes;
  const time = quote
    ? pitchReservationTimeLabel(
        quote.startsAt,
        quote.endsAt,
        quote.timeZone,
        language === "ar" ? "ar-TN-u-nu-latn" : language,
      )
    : null;
  const venueClock = quote
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: quote.timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
    : null;
  const venueRange =
    quote && venueClock
      ? `${venueClock.format(new Date(quote.startsAt))}–${venueClock.format(new Date(quote.endsAt))} · ${quote.timeZone}`
      : null;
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
    <PitchSheet title={target.placeName} onClose={onClose} closeLabel={t("closeSheet")}>
      <div className="pitch-sheet-fields pitch-reservation">
        <p className="pitch-noticebox">
          {target.resourceName}
          {time ? (
            <>
              <br />
              {time.device}
              {venueRange ? (
                <>
                  <br />
                  {t("venueTime", { zone: venueRange })}
                </>
              ) : null}
            </>
          ) : (
            <>
              <br />
              {target.durationMinutes === slot
                ? `${target.localStart}–${target.localEnd}`
                : target.localStart}
            </>
          )}
          {quote ? (
            <strong>
              {t("reservationTotal", { minutes: quote.durationMinutes })}{" "}
              {free
                ? t("bookingFree")
                : `${formatPitchHourlyRate(quote.amountMinor, quote.currency)} ${quote.currency}`}
            </strong>
          ) : null}
        </p>

        {onDurationChange ? (
          <fieldset className="pitch-slot-duration">
            <legend>{t("reservationDuration")}</legend>
            <div className="pitch-slot-duration__stepper">
              <button
                type="button"
                aria-label={t("decreaseBookingDuration")}
                disabled={confirming || target.durationMinutes <= slot}
                onClick={() => onDurationChange(target.durationMinutes - slot)}
              >
                −
              </button>
              <output aria-live="polite">
                {t("slotMinutes", { minutes: target.durationMinutes })}
              </output>
              <button
                type="button"
                aria-label={t("increaseBookingDuration")}
                disabled={confirming || target.durationMinutes + slot > 1440}
                onClick={() => onDurationChange(target.durationMinutes + slot)}
              >
                +
              </button>
            </div>
            <p className="pitch-note">{t("bookingDurationStep", { minutes: slot })}</p>
          </fieldset>
        ) : null}
        {noShowWarning ? (
          <PitchYellowCardNotice expiresAt={noShowWarning.expiresAt} audience="CUSTOMER" />
        ) : null}

        {quote ? (
          <>
            {!free ? (
              <fieldset className="pitch-sheet-fields">
                <legend>{t("paymentArrangement")}</legend>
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
                      <strong>{t(choice.label)}</strong>
                      <small>{t(choice.hint)}</small>
                    </span>
                  </label>
                ))}
                {paymentMethod === "PAY_BY_PHONE" && placePhone ? (
                  <a className="pitch-btn" href={`tel:${placePhone.replace(/[^+\d]/g, "")}`}>
                    {t("callNow", { phone: placePhone })}
                  </a>
                ) : null}
                <p className="pitch-note">{t("bookingPaymentNotice")}</p>
              </fieldset>
            ) : null}
          </>
        ) : error ? null : (
          <p className="pitch-note" role="status">
            {t("checkingCurrentPrice")}
          </p>
        )}

        {quote ? (
          <div className="pitch-sheet-fields">
            <label htmlFor={phoneId}>{t("yourPhone")}</label>
            <input
              id={phoneId}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder={t("phoneLabel")}
              value={callbackPhone}
              onChange={(event) => onCallbackPhoneChange(event.target.value)}
              aria-describedby={`${phoneId}-hint`}
              required
            />
            <small id={`${phoneId}-hint`}>{t("bookingPhoneHint")}</small>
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
                ? t("reservingPitch")
                : free
                  ? t("confirmFreeReservation")
                  : t(paymentMethod === "CASH" ? "reserveCash" : "reservePhone")}
            </button>
          ) : null}
          <button type="button" className="pitch-btn" onClick={onClose}>
            {t("chooseAnotherTime")}
          </button>
        </div>
      </div>
    </PitchSheet>
  );
}
