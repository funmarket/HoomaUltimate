import type {
  VenueBooking,
  VenueListing,
  VenueOption,
  VenuePaymentMethod,
  VenueQuote,
  VenueSlot,
} from "@hooma/contracts/venues";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PlayChoices } from "../events/PlayChoices";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { HoomaApiError } from "../http";
import { useVenuesApi } from "./api";
import { optionTitle } from "./venue-catalogue";
import { venueDetailPath, venueOwnerPath, venuesPath } from "./venue-paths";
import { venueDateTime, venueError, venueLocalDate, venueMoney } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueFeedback, VenueFrame, useVenueSharedText } from "./VenueFrame";

function BookingFlow({ listing }: { readonly listing: VenueListing & { timezone: string } }) {
  const { t, language } = useVenuesText();
  const api = useVenuesApi();
  const navigate = useNavigate();
  const initialDate = venueLocalDate(listing.timezone);
  const [optionId, setOptionId] = useState(listing.options[0]?.id ?? "");
  const option = listing.options.find(({ id }) => id === optionId);
  const [date, setDate] = useState(initialDate);
  const [units, setUnits] = useState(1);
  const [quantity, setQuantity] = useState(option?.minQuantity ?? 1);
  const [selectedSlot, setSelectedSlot] = useState<VenueSlot>();
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [quote, setQuote] = useState<VenueQuote>();
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [payment, setPayment] = useState<VenuePaymentMethod | "">(listing.paymentMethods[0] ?? "");
  const [step, setStep] = useState("option");
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState(false);
  const [receipt, setReceipt] = useState<VenueBooking>();
  const inFlight = useRef(false);
  const idempotency = useRef<{ quoteId: string; key: string } | null>(null);

  const availability = useCallback(
    (signal: AbortSignal) =>
      api.availability(listing.id, { optionId, date, units, quantity }, signal),
    [api, listing.id, optionId, date, units, quantity],
  );
  const canReadSlots = Boolean(
    option &&
    date &&
    units >= 1 &&
    units <= option.maxUnits &&
    quantity >= option.minQuantity &&
    quantity <= option.maxQuantity,
  );
  const slots = useVenueRead(canReadSlots && step === "time" ? availability : null);

  function clearSelection() {
    setSelectedSlot(undefined);
    setQuote(undefined);
    setError(undefined);
  }

  function chooseOption(next: VenueOption) {
    setOptionId(next.id);
    setQuantity(next.minQuantity);
    setUnits(1);
    clearSelection();
  }

  async function calculate() {
    if (!selectedSlot || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(undefined);
    try {
      const result = await api.quote(listing.id, {
        optionId,
        startsAt: selectedSlot.startsAt,
        quantity,
        units,
        extraIds,
      });
      setQuote(result.quote);
    } catch (reason) {
      setError(reason);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function book(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== "review" || !quote || !payment || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(undefined);
    const key =
      idempotency.current?.quoteId === quote.id ? idempotency.current.key : crypto.randomUUID();
    idempotency.current = { quoteId: quote.id, key };
    try {
      const { booking } = await api.book(listing.id, {
        quoteId: quote.id,
        idempotencyKey: key,
        paymentMethod: payment,
        notes,
        ...(phone.trim() ? { contactPhone: phone.trim() } : {}),
      });
      setReceipt(booking);
    } catch (reason) {
      if (reason instanceof HoomaApiError && reason.status === 409) setQuote(undefined);
      setError(reason);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  if (receipt) {
    return (
      <VenueFrame title={t("requestSent")} backTo={venueDetailPath(listing.id)}>
        <div className="venues-section" role="status">
          <strong>{t(receipt.status)}</strong>
          <p dir="auto">
            {receipt.listingTitle} · {venueDateTime(receipt.startsAt, language)}
          </p>
          <p>{venueMoney(receipt.totalMinor, receipt.currency, language)}</p>
          <Link to={`${venueOwnerPath}?view=bookings`} className="hooma-solid-action">
            {t("myBookings")}
          </Link>
        </div>
      </VenueFrame>
    );
  }

  return (
    <div className="hooma-lane--content">
      <form className="venues-flow play-form" onSubmit={(event) => void book(event)}>
        <PlayStepFlow
          publish={{ label: t("requestBooking"), pending, disabled: !quote }}
          onStepChange={setStep}
          onExit={() => navigate(venueDetailPath(listing.id))}
          alert={error ? venueError(error, t, "bookError") : undefined}
        >
          <PlayStep id="option" title={t("whichOffer")}>
            <PlayChoices
              legend={t("whichOffer")}
              hideLegend
              name="venue-option"
              layout="rail"
              required
              value={optionId}
              onChange={(id) => {
                const next = listing.options.find((item) => item.id === id);
                if (next) chooseOption(next);
              }}
              options={listing.options.map((item) => ({
                value: item.id,
                label: optionTitle(item, t),
                note: venueMoney(item.priceMinor, listing.currency, language),
              }))}
            />
          </PlayStep>
          <PlayStep id="date" title={t("whichDay")}>
            <label className="venues-field">
              {t("date")}
              <input
                type="date"
                required
                min={initialDate}
                value={date}
                onChange={(event) => {
                  setDate(event.currentTarget.value);
                  clearSelection();
                }}
              />
            </label>
            <p className="venues-muted">{t("scheduleZone", { timezone: listing.timezone })}</p>
          </PlayStep>
          <PlayStep id="size" title={t("sizeTitle")}>
            <div className="venues-fields">
              <label className="venues-field">
                {t("participants")}
                <input
                  type="number"
                  required
                  min={option?.minQuantity ?? 1}
                  max={option?.maxQuantity ?? 1}
                  value={quantity || ""}
                  onChange={(event) => {
                    setQuantity(Number(event.currentTarget.value));
                    clearSelection();
                  }}
                />
              </label>
              <label className="venues-field">
                {t("consecutive")}
                <input
                  type="number"
                  required
                  min={1}
                  max={option?.maxUnits ?? 1}
                  value={units || ""}
                  onChange={(event) => {
                    setUnits(Number(event.currentTarget.value));
                    clearSelection();
                  }}
                />
              </label>
            </div>
          </PlayStep>
          <PlayStep id="time" title={t("pickTime")}>
            <VenueFeedback
              loading={slots.loading}
              error={slots.error ? venueError(slots.error, t, "readError") : undefined}
              retry={slots.retry}
            />
            {slots.value?.slots.length ? (
              <div className="venues-row">
                {slots.value.slots.map((slot) => (
                  <button
                    type="button"
                    className="hooma-outline-control hooma-action"
                    aria-pressed={selectedSlot?.startsAt === slot.startsAt}
                    disabled={!slot.available}
                    key={slot.startsAt}
                    onClick={() => {
                      setSelectedSlot(slot);
                      setQuote(undefined);
                      setError(undefined);
                    }}
                  >
                    {venueDateTime(slot.startsAt, language)}
                    {!slot.available ? ` · ${t("unavailable")}` : ""}
                  </button>
                ))}
              </div>
            ) : null}
            {step === "time" &&
            !selectedSlot &&
            !slots.loading &&
            !slots.error &&
            !slots.value?.slots.some((slot) => slot.available) ? (
              <p>{t("noSlots")}</p>
            ) : null}
            <input
              className="venues-validity"
              type="text"
              tabIndex={-1}
              readOnly={false}
              required
              aria-label={t("pickTime")}
              value={selectedSlot?.startsAt ?? ""}
              onChange={() => undefined}
            />
          </PlayStep>
          {listing.extras.length ? (
            <PlayStep id="extras" title={t("whichExtras")}>
              {listing.extras.map((extra) => (
                <label key={extra.id} className="venues-check">
                  <input
                    type="checkbox"
                    checked={extraIds.includes(extra.id)}
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      setExtraIds((current) =>
                        checked ? [...current, extra.id] : current.filter((id) => id !== extra.id),
                      );
                      setQuote(undefined);
                    }}
                  />
                  {extra.name} · {venueMoney(extra.priceMinor, listing.currency, language)} ·{" "}
                  {t(extra.rateBasis)}
                </label>
              ))}
            </PlayStep>
          ) : null}
          <PlayStep id="payment" title={t("howPay")}>
            <PlayChoices
              legend={t("howPay")}
              hideLegend
              name="venue-payment"
              layout="rail"
              required
              value={payment}
              onChange={(value) => setPayment(value as VenuePaymentMethod)}
              options={listing.paymentMethods.map((value) => ({ value, label: t(value) }))}
            />
            <p>{t("offlinePayment")}</p>
            <label className="venues-field">
              {t("contactPhone")}
              <input
                type="tel"
                autoComplete="tel"
                maxLength={30}
                value={phone}
                onChange={(event) => setPhone(event.currentTarget.value)}
              />
            </label>
            <label className="venues-field">
              {t("specialRequests")}
              <textarea
                value={notes}
                maxLength={2000}
                rows={3}
                onChange={(event) => setNotes(event.currentTarget.value)}
              />
            </label>
            {listing.instructions ? <p dir="auto">{listing.instructions}</p> : null}
          </PlayStep>
          <PlayStep id="review" title={t("reviewBooking")}>
            {quote ? (
              <>
                <p>
                  {venueDateTime(quote.startsAt, language)} –{" "}
                  {venueDateTime(quote.endsAt, language)}
                </p>
                <dl className="venues-quote">
                  {quote.lines.map((line, index) => (
                    <div key={index}>
                      <dt dir="auto">
                        {line.label} × {new Intl.NumberFormat(language).format(line.quantity)}
                      </dt>
                      <dd>{venueMoney(line.amountMinor, quote.currency, language)}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>{t("total")}</dt>
                    <dd>{venueMoney(quote.totalMinor, quote.currency, language)}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                disabled={pending || !selectedSlot}
                onClick={() => void calculate()}
              >
                {t(pending ? "loading" : "getQuote")}
              </button>
            )}
          </PlayStep>
        </PlayStepFlow>
      </form>
    </div>
  );
}

export function VenueBookingPage() {
  useVenueSharedText("play");
  const { listingId } = useParams();
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const read = useCallback(
    (signal: AbortSignal) => api.detail(listingId ?? "", signal),
    [api, listingId],
  );
  const { value, loading, error, retry } = useVenueRead(listingId ? read : null);
  if (value?.timezone)
    return <BookingFlow key={value.id} listing={{ ...value, timezone: value.timezone }} />;
  return (
    <VenueFrame title={t("book")} backTo={venuesPath}>
      <VenueFeedback
        loading={loading}
        error={error ? venueError(error, t, "readError") : undefined}
        retry={retry}
      />
    </VenueFrame>
  );
}
