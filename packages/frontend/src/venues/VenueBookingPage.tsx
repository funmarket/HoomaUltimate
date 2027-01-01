import { venueGuestQuestions, venueGuestAnswerSnapshot } from "@hooma/contracts/venues";
import type {
  VenueBooking,
  VenueListing,
  VenueOption,
  VenuePaymentMethod,
  VenueQuote,
  VenueSlot,
} from "@hooma/contracts/venues";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Banknote, Ticket, CalendarDays, Clock, MapPin } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { HoomaApiError } from "../http";
import { useVenuesApi } from "./api";
import { optionTitle } from "./venue-catalogue";
import { venueDetailPath, venueOwnerPath, venuesPath } from "./venue-paths";
import { venueDateTime, venueError, venueLocalDate, venueMoney } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueFeedback, VenueFrame, useVenueSharedText } from "./VenueFrame";
import { VenueGuestQuestion } from "./VenueGuestQuestion";
import { VenueAnswer } from "./VenueAnswer";
import { VenueQuantityControl } from "./VenueQuantityControl";
import { VenueBookingReview } from "./VenueBookingReview";

function BookingOverview({ listing }: { readonly listing: VenueListing }) {
  const { t, catalogue } = useVenuesText();
  return (
    <section className="venues-review__summary">
      <strong dir="auto">{listing.title}</strong>
      {listing.place ? (
        <p>
          <MapPin size={16} aria-hidden="true" />
          {[listing.place.name, listing.place.address].filter(Boolean).join(" · ")}
        </p>
      ) : (
        <p>{t("independent")}</p>
      )}
      {listing.description ? <p dir="auto">{listing.description}</p> : null}
      <ul className="venues-feature-badges">
        {listing.amenities.map((item) => (
          <li key={item}>{catalogue(item)}</li>
        ))}
      </ul>
    </section>
  );
}

function BookingFlow({ listing }: { readonly listing: VenueListing & { timezone: string } }) {
  const { t, catalogue, language } = useVenuesText();
  const api = useVenuesApi();
  const navigate = useNavigate();
  const initialDate = venueLocalDate(listing.timezone);
  const [optionId, setOptionId] = useState(listing.options[0]?.id ?? "");
  const option = listing.options.find(({ id }) => id === optionId);
  const [date, setDate] = useState("");
  const [dateWindowStart, setDateWindowStart] = useState(initialDate);
  const [units, setUnits] = useState(1);
  const [quantity, setQuantity] = useState(option?.minQuantity ?? 1);
  const [selectedSlot, setSelectedSlot] = useState<VenueSlot>();
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [guestValues, setGuestValues] = useState<Record<string, string | number>>({});
  const guestQuestions = venueGuestQuestions(listing, extraIds);
  const applicableGuestQuestions = [...guestQuestions.session, ...guestQuestions.equipment];
  const applicableValues: Record<string, string | number> = {};
  for (const { id } of applicableGuestQuestions) {
    const value = guestValues[id];
    if (value !== undefined) applicableValues[id] = value;
  }
  function setGuestValue(id: string, value: string | number | undefined) {
    setGuestValues((previous) => {
      const next = { ...previous };
      if (value === undefined) delete next[id];
      else next[id] = value;
      return next;
    });
  }
  const [quote, setQuote] = useState<VenueQuote>();
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [payment, setPayment] = useState<VenuePaymentMethod | "">(listing.paymentMethods[0] ?? "");
  const firstStep = listing.options.length > 1 ? "option" : "date";
  const [step, setStep] = useState<string>(firstStep);
  const [requestedStep, setRequestedStep] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState(false);
  const [receipt, setReceipt] = useState<VenueBooking>();
  const inFlight = useRef(false);
  const quoteRevision = useRef(0);
  const idempotency = useRef<{ quoteId: string; key: string } | null>(null);

  const availability = useCallback(
    (signal: AbortSignal) =>
      api.availability(listing.id, { optionId, date, units, quantity }, signal),
    [api, listing.id, optionId, date, units, quantity],
  );
  const minimumQuantity = option?.minQuantity ?? 1;
  const readAvailableDays = useCallback(
    (signal: AbortSignal) =>
      api.availabilityDays(
        listing.id,
        { optionId, date: dateWindowStart, quantity: minimumQuantity, units: 1, days: 7 },
        signal,
      ),
    [api, listing.id, optionId, dateWindowStart, minimumQuantity],
  );
  const availableDays = useVenueRead(
    option && dateWindowStart && step === "date" ? readAvailableDays : null,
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
    quoteRevision.current += 1;
    setSelectedSlot(undefined);
    setQuote(undefined);
    setError(undefined);
  }

  function chooseOption(next: VenueOption) {
    setOptionId(next.id);
    setQuantity(next.minQuantity);
    setUnits(1);
    setDate("");
    clearSelection();
  }

  async function calculate() {
    if (!selectedSlot || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(undefined);
    const revision = quoteRevision.current;
    try {
      const result = await api.quote(listing.id, {
        optionId,
        startsAt: selectedSlot.startsAt,
        quantity,
        units,
        extraIds,
      });
      if (revision === quoteRevision.current) setQuote(result.quote);
    } catch (reason) {
      if (revision === quoteRevision.current) setError(reason);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function book(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== "review" || !quote || !payment || inFlight.current) return;
    const contactPhone = String(new FormData(event.currentTarget).get("contactPhone") ?? "").trim();
    if (!contactPhone || !venueGuestAnswerSnapshot(listing, extraIds, applicableValues)) {
      setError(new Error(t("invalid")));
      return;
    }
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
        contactPhone,
        guestAnswers: applicableValues,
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
          initialStep={firstStep}
          presentation={{
            title: t(listing.kind === "GYM" ? "join" : "book"),
            closeLabel: t("closeFlow"),
            sections: [
              t("sectionSession"),
              t("sectionEquipment"),
              t("sectionContact"),
              t("sectionReview"),
            ],
          }}
          publish={{ label: t("requestBooking"), pending, disabled: !quote }}
          summary={
            quote || option ? (
              <div className="venues-booking-total">
                <span>{t(quote ? "total" : "price")}</span>
                <strong>
                  {quote
                    ? venueMoney(quote.totalMinor, quote.currency, language)
                    : option
                      ? venueMoney(option.priceMinor, listing.currency, language)
                      : null}
                </strong>
              </div>
            ) : undefined
          }
          summaryOnEveryStep
          requestedStep={requestedStep}
          onStepChange={(id) => {
            setStep(id);
            setRequestedStep(undefined);
            if (id === "review" && !quote && selectedSlot) void calculate();
          }}
          onExit={() => navigate(venueDetailPath(listing.id))}
          alert={error ? venueError(error, t, "bookError") : undefined}
        >
          {listing.options.length > 1 ? (
            <PlayStep id="option" title={t("whichOffer")} section={t("sectionSession")}>
              <div className="venues-answer-list">
                {listing.options.map((item) => (
                  <VenueAnswer
                    key={item.id}
                    selected={item.id === optionId}
                    icon={<Ticket size={22} aria-hidden="true" />}
                    description={venueMoney(item.priceMinor, listing.currency, language)}
                    onClick={() => chooseOption(item)}
                  >
                    {optionTitle(item, t)}
                  </VenueAnswer>
                ))}
              </div>
              <BookingOverview listing={listing} />
            </PlayStep>
          ) : null}
          <PlayStep id="date" title={t("whichDay")} section={t("sectionSession")}>
            <VenueFeedback
              loading={availableDays.loading}
              error={
                availableDays.error ? venueError(availableDays.error, t, "readError") : undefined
              }
              retry={availableDays.retry}
            />
            {availableDays.value && !availableDays.value.dates.length ? (
              <p>{t("noSlots")}</p>
            ) : null}
            <div className="venues-answer-list">
              {availableDays.value?.dates.map((value) => (
                <VenueAnswer
                  key={value}
                  selected={date === value}
                  icon={<CalendarDays size={22} aria-hidden="true" />}
                  onClick={() => {
                    setDate(value);
                    clearSelection();
                  }}
                >
                  {new Intl.DateTimeFormat(language, {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(value + "T12:00:00Z"))}
                </VenueAnswer>
              ))}
            </div>
            <label className="hooma-touch-field">
              {t("date")}
              <input
                type="date"
                min={initialDate}
                value={dateWindowStart}
                onChange={(event) => {
                  setDateWindowStart(event.currentTarget.value);
                  setDate("");
                  clearSelection();
                }}
              />
            </label>
            <input
              className="venues-validity"
              tabIndex={-1}
              required
              aria-label={t("whichDay")}
              value={date}
              onChange={() => undefined}
            />
            <p className="venues-muted">{t("scheduleZone", { timezone: listing.timezone })}</p>
            <BookingOverview listing={listing} />
          </PlayStep>
          {option && option.maxUnits > 1 ? (
            <PlayStep id="units" title={t("consecutive")} section={t("sectionSession")}>
              <div className="venues-answer-list">
                {Array.from({ length: option.maxUnits }, (_, index) => index + 1).map((value) => (
                  <VenueAnswer
                    key={value}
                    selected={units === value}
                    icon={<Clock size={22} aria-hidden="true" />}
                    description={new Intl.NumberFormat(language, {
                      style: "unit",
                      unit: "minute",
                      unitDisplay: "long",
                    }).format(option.durationMinutes * value)}
                    onClick={() => {
                      setUnits(value);
                      clearSelection();
                    }}
                  >
                    {value} × {optionTitle(option, t)}
                  </VenueAnswer>
                ))}
              </div>
            </PlayStep>
          ) : null}
          {guestQuestions.session.map((question) => (
            <PlayStep
              key={question.id}
              id={question.id}
              title={catalogue(question.label)}
              section={t("sectionSession")}
            >
              <VenueGuestQuestion
                question={question}
                value={guestValues[question.id]}
                onChange={(value) => setGuestValue(question.id, value)}
              />
            </PlayStep>
          ))}
          {option && option.maxQuantity > option.minQuantity ? (
            <PlayStep id="size" title={t("participants")} section={t("sectionSession")}>
              <VenueQuantityControl
                label={t("participants")}
                value={quantity}
                min={option.minQuantity}
                max={option.maxQuantity}
                onChange={(value) => {
                  setQuantity(value);
                  clearSelection();
                }}
              />
            </PlayStep>
          ) : null}
          <PlayStep id="time" title={t("pickTime")} section={t("sectionSession")}>
            <VenueFeedback
              loading={slots.loading}
              error={slots.error ? venueError(slots.error, t, "readError") : undefined}
              retry={slots.retry}
            />
            {slots.value?.slots.length ? (
              <div className="venues-slot-grid">
                {slots.value.slots.map((slot) => (
                  <button
                    type="button"
                    className="venues-answer"
                    aria-pressed={selectedSlot?.startsAt === slot.startsAt}
                    disabled={!slot.available}
                    key={slot.startsAt}
                    onClick={() => {
                      quoteRevision.current += 1;
                      setSelectedSlot(slot);
                      setQuote(undefined);
                      setError(undefined);
                    }}
                  >
                    {new Intl.DateTimeFormat(language, {
                      hour: "numeric",
                      minute: "2-digit",
                      timeZone: listing.timezone,
                    }).format(new Date(slot.startsAt))}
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
            <PlayStep id="extras" title={t("whichExtras")} section={t("sectionEquipment")}>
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
                      quoteRevision.current += 1;
                      setQuote(undefined);
                    }}
                  />
                  {extra.name} · {venueMoney(extra.priceMinor, listing.currency, language)} ·{" "}
                  {t(extra.rateBasis)}
                </label>
              ))}
            </PlayStep>
          ) : null}
          {guestQuestions.equipment.map((question) => (
            <PlayStep
              key={question.id}
              id={question.id}
              title={catalogue(question.label)}
              section={t("sectionEquipment")}
            >
              {question.id === "entry-requirements" && listing.safety ? (
                <div className="venues-fields">
                  {listing.safety.minimumAge ? (
                    <p>
                      {catalogue("Minimum age")}: {listing.safety.minimumAge}
                    </p>
                  ) : null}
                  {listing.safety.flags.includes("license") ? (
                    <p>{catalogue("License required")}</p>
                  ) : null}
                  {listing.safety.instructions ? (
                    <p dir="auto">{listing.safety.instructions}</p>
                  ) : null}
                </div>
              ) : null}
              <VenueGuestQuestion
                question={question}
                value={guestValues[question.id]}
                onChange={(value) => setGuestValue(question.id, value)}
              />
            </PlayStep>
          ))}
          <PlayStep id="request" title={t("specialRequests")} section={t("sectionContact")}>
            <label className="hooma-touch-field">
              <textarea
                aria-label={t("specialRequests")}
                value={notes}
                maxLength={2000}
                rows={4}
                onChange={(event) => setNotes(event.currentTarget.value)}
              />
            </label>
            {listing.instructions ? <p dir="auto">{listing.instructions}</p> : null}
          </PlayStep>
          <PlayStep id="phone" title={t("contactPhone")} section={t("sectionContact")}>
            <label className="hooma-touch-field">
              <input
                aria-label={t("contactPhone")}
                name="contactPhone"
                type="tel"
                required
                autoComplete="tel"
                maxLength={40}
                defaultValue={phone}
                onInput={(event) => setPhone(event.currentTarget.value)}
              />
            </label>
          </PlayStep>
          <PlayStep id="payment" title={t("howPay")} section={t("sectionContact")}>
            <div className="venues-answer-list">
              {listing.paymentMethods.map((value) => (
                <VenueAnswer
                  key={value}
                  selected={payment === value}
                  icon={<Banknote size={22} aria-hidden="true" />}
                  onClick={() => setPayment(value)}
                >
                  {t(value)}
                </VenueAnswer>
              ))}
            </div>
            <p>{t("offlinePayment")}</p>
            <input
              className="venues-validity"
              tabIndex={-1}
              required
              aria-label={t("howPay")}
              value={payment}
              onChange={() => undefined}
            />
          </PlayStep>
          <PlayStep id="review" title={t("reviewBooking")} section={t("sectionReview")}>
            <VenueBookingReview
              listing={listing}
              option={option}
              date={date}
              quantity={quantity}
              units={units}
              selectedSlot={selectedSlot}
              quote={quote}
              payment={payment}
              extraIds={extraIds}
              notes={notes}
              phone={phone}
              guestQuestions={applicableGuestQuestions}
              guestValues={applicableValues}
              pending={pending}
              onCalculate={() => void calculate()}
              onEdit={setRequestedStep}
            />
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
