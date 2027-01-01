import {
  venueGuestQuestions,
  VENUE_ACTIVITY_CATALOG,
  venueGuestAnswerSnapshot,
  canOpenVenueMatch,
  venueClassPack,
} from "@hooma/contracts/venues";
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
import { VenueStep, VenueGuide } from "./VenueGuide";
import { HoomaApiError } from "../http";
import { useVenuesApi } from "./api";
import { venueDetailPath, venueOwnerPath, venuesPath } from "./venue-paths";
import { venueDateTime, venueError, venueLocalDate, venueMoney } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueFeedback, VenueFrame, useVenueSharedText } from "./VenueFrame";
import {
  useBookingSessionQuestions,
  useBookingEquipmentQuestions,
  useBookingContactQuestions,
} from "./BookingQuestions";
import { VenueBookingReview } from "./VenueBookingReview";

function BookingFlow({ listing }: { readonly listing: VenueListing & { timezone: string } }) {
  const { t, language } = useVenuesText();
  const api = useVenuesApi();
  const navigate = useNavigate();
  const initialDate = venueLocalDate(listing.timezone);
  const [optionId, setOptionId] = useState(listing.options[0]?.id ?? "");
  const listingActivityCategory =
    VENUE_ACTIVITY_CATALOG.find((item) => item.id === listing.activityId)?.category ??
    listing.customCategory;
  const option = listing.options.find(({ id }) => id === optionId);
  const dateOnlyPass = Boolean(
    option && ["DAY_PASS", "MEMBERSHIP", "VISIT_PACK"].includes(option.unit),
  );
  const [date, setDate] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [dateWindowStart, setDateWindowStart] = useState(initialDate);
  const [units, setUnits] = useState(1);
  const [bundle, setBundle] = useState(false);
  const pack = option ? venueClassPack(listing, option) : null;
  const useBundle = Boolean(pack && bundle);
  const [quantity, setQuantity] = useState(option?.minQuantity ?? 1);
  const [open, setOpen] = useState(false);
  const [openSpots, setOpenSpots] = useState(1);
  const openEligible =
    !!option && canOpenVenueMatch(listing, option) && quantity < option.maxQuantity;
  const reservedQuantity = quantity + (open && openEligible ? openSpots : 0);
  function clearQuoteForOpenMatch() {
    quoteRevision.current += 1;
    setQuote(undefined);
    setError(undefined);
  }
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
      api.availability(listing.id, { optionId, date, units, quantity: reservedQuantity }, signal),
    [api, listing.id, optionId, date, units, reservedQuantity],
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
    reservedQuantity >= option.minQuantity &&
    reservedQuantity <= option.maxQuantity,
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
    setOpen(false);
    setOpenSpots(1);
    setUnits(1);
    setBundle(false);
    setDate("");
    clearSelection();
  }

  async function calculate() {
    if ((!selectedSlot && !(dateOnlyPass && date)) || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(undefined);
    const revision = quoteRevision.current;
    try {
      // A day pass or membership starts at the actual first available opening time.
      // It has no artificial guest-selected kickoff time.
      let slot = selectedSlot;
      if (!slot && dateOnlyPass) {
        const read = await api.availability(listing.id, {
          optionId,
          date,
          quantity: reservedQuantity,
          units,
        });
        slot = read.slots.find(({ available }) => available);
      }
      if (!slot) throw new Error(t("noSlots"));
      if (revision !== quoteRevision.current) return;
      setSelectedSlot(slot);
      const result = await api.quote(listing.id, {
        optionId,
        startsAt: slot.startsAt,
        quantity: reservedQuantity,
        units,
        extraIds,
        ...(open && openEligible ? { openSpots } : {}),
        ...(useBundle ? { bundle: true } : {}),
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

  const sessionQuestions = useBookingSessionQuestions({
    listing,
    optionId,
    option,
    dateOnlyPass,
    date,
    setDate,
    calendarOpen,
    setCalendarOpen,
    dateWindowStart,
    setDateWindowStart,
    initialDate,
    availableDays,
    slots,
    step,
    chooseOption,
    clearSelection,
    units,
    setUnits,
    useBundle,
    pack,
    setBundle,
    guestQuestions,
    guestValues,
    setGuestValue,
    quantity,
    setQuantity,
    setOpen,
    setOpenSpots,
    listingActivityCategory,
    selectedSlot,
    onSlot: (slot) => {
      quoteRevision.current += 1;
      setSelectedSlot(slot);
      setQuote(undefined);
      setError(undefined);
    },
  });
  const equipmentQuestions = useBookingEquipmentQuestions({
    listing,
    option,
    extraIds,
    guestQuestions,
    guestValues,
    setGuestValue,
    openEligible,
    open,
    setOpen,
    openSpots,
    setOpenSpots,
    quantity,
    clearQuoteForOpenMatch,
    toggleExtra: (id, checked) => {
      setExtraIds((current) =>
        checked ? [...current, id] : current.filter((item) => item !== id),
      );
      quoteRevision.current += 1;
      setQuote(undefined);
    },
  });
  const contactQuestions = useBookingContactQuestions({
    listing,
    notes,
    setNotes,
    phone,
    setPhone,
    payment,
    setPayment,
  });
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
      <form className="venues-flow" onSubmit={(event) => void book(event)}>
        <VenueGuide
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
                      ? venueMoney(
                          useBundle && pack
                            ? Math.round(
                                (option.priceMinor *
                                  pack.count *
                                  (option.rateBasis === "PERSON" ? quantity : 1) *
                                  (100 - pack.discount)) /
                                  100,
                              )
                            : option.priceMinor,
                          listing.currency,
                          language,
                        )
                      : null}
                </strong>
              </div>
            ) : undefined
          }
          requestedStep={requestedStep}
          onStepChange={(id) => {
            setStep(id);
            setRequestedStep(undefined);
            if (id === "review" && !quote && (selectedSlot || (dateOnlyPass && date)))
              void calculate();
          }}
          onExit={() => navigate(venueDetailPath(listing.id))}
          alert={error ? venueError(error, t, "bookError") : undefined}
        >
          {sessionQuestions}
          {equipmentQuestions}
          {contactQuestions}
          <VenueStep id="review" title={t("reviewRequestQuestion")} section={t("sectionReview")}>
            <VenueBookingReview
              listing={listing}
              option={option}
              date={date}
              quantity={quantity}
              openSpots={open && openEligible ? openSpots : 0}
              reservedQuantity={reservedQuantity}
              units={units}
              bundle={useBundle}
              selectedSlot={selectedSlot}
              dateOnlyPass={dateOnlyPass}
              quote={quote}
              payment={payment}
              extraIds={extraIds}
              notes={notes}
              phone={phone}
              guestQuestions={guestQuestions}
              guestValues={applicableValues}
              pending={pending}
              onCalculate={() => void calculate()}
              onEdit={setRequestedStep}
            />
          </VenueStep>
        </VenueGuide>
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
