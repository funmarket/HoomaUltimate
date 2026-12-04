import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type {
  PitchAvailableSlot,
  PitchBookingPaymentMethod,
  PitchRentalQuote,
  PublicPitch,
} from "@hooma/contracts/pitch";
import { HoomaApiError } from "../http";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { createPitchApi } from "./api";
import { PitchAvailabilityResults } from "./PitchAvailabilityResults";
import { PitchBookingAttemptRecovery } from "./PitchBookingAttemptRecovery";
import { PitchReservationConfirmation } from "./PitchReservationConfirmation";
import { PitchReservationProgress } from "./PitchReservationProgress";
import { PitchSearchBar } from "./PitchSearchBar";
import { PitchTicket } from "./PitchTicket";
import { parsePitchSearchFilters, serializePitchSearchFilters } from "./pitch-search-state";
import {
  getPitchBookingAttemptStorage,
  getOrCreatePitchBookingAttemptKey,
} from "./pitch-booking-attempt";
import {
  isDefinitePitchBookingRejection,
  pitchBookingInteractionContext,
} from "./pitch-booking-interaction";
import { matchesPitchCalendarBookingIntent } from "./pitch-calendar-booking-path";
import { usePitchBookingRecovery } from "./usePitchBookingRecovery";
import { usePitchAvailabilitySearch } from "./usePitchAvailabilitySearch";

type PitchSource = "OWNER" | "FANHUB" | "LEGACY";

export function PitchPage() {
  const { api: hoomaApi, transport, protectedError, authenticationHref } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const searchKey = searchParams.toString();
  const today = localDateString();
  const filters = useMemo(() => parsePitchSearchFilters(searchKey, today), [searchKey, today]);
  const filterQuery = serializePitchSearchFilters(filters);
  const searchActive = searchParams.has("date");
  const calendarIntent = searchParams.get("calendarIntent") === "1";
  const selectedBookingResourceId = searchParams.get("bookResource");
  const searchContext = pitchBookingInteractionContext(searchParams, searchActive, filterQuery);
  const rebookResourceId = searchParams.get("rebookResourceId");
  const rebookPreferredStart = searchParams.get("rebookPreferredStart");
  const [items, setItems] = useState<PublicPitch[]>([]);
  const availabilityQuery = useMemo(
    () => ({
      ...filters,
      ...(selectedBookingResourceId ? { resourceId: selectedBookingResourceId } : {}),
    }),
    [filters, selectedBookingResourceId],
  );
  const [accountHref, setAccountHref] = useState<string | null>(null);
  const continuedIntent = useRef<string | null>(null);
  const [bookingError, setBookingError] = useState("");
  const [bookingMessage, setBookingMessage] = useState("");
  const [createdBookingId, setCreatedBookingId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PitchBookingPaymentMethod>(
    searchParams.get("bookPaymentMethod") === "PAY_BY_PHONE" ? "PAY_BY_PHONE" : "CASH",
  );
  const [pendingSlot, setPendingSlot] = useState<string | null>(null);
  const [quotedBooking, setQuotedBooking] = useState<{
    readonly slot: PitchAvailableSlot;
    readonly quote: PitchRentalQuote;
  } | null>(null);
  const [activeSource, setActiveSource] = useState<PitchSource>("OWNER");
  const [error, setError] = useState("");
  const quoteRequestSequence = useRef(0);
  const bookingRequestSequence = useRef(0);
  const currentSearchContext = useRef(searchContext);
  const previousSearchContext = useRef(searchContext);
  currentSearchContext.current = searchContext;
  const bookingAttemptKeys = useRef(new Map<string, string>());
  const {
    availability,
    setAvailability,
    loading: availabilityLoading,
    error: availabilityError,
  } = usePitchAvailabilitySearch(
    api,
    availabilityQuery,
    searchContext,
    searchActive,
    protectedError,
  );
  const selectedCalendarSlot = calendarIntent
    ? availability?.items.find((slot) =>
        matchesPitchCalendarBookingIntent(searchParams, {
          ...slot,
          placeId: slot.place.id,
          durationMinutes: slot.slotDurationMinutes,
        }),
      )
    : undefined;
  const bookingRecovery = usePitchBookingRecovery({
    hoomaApi,
    bookingApi: api,
    protectedError,
    quoteRequestSequence,
    bookingRequestSequence,
    currentSearchContext,
    bookingAttemptKeys,
    setBookingError,
    setBookingMessage,
    setCreatedBookingId,
    setPendingSlot,
    setAvailability,
    setQuotedBooking,
  });

  useLayoutEffect(() => {
    if (previousSearchContext.current === searchContext) return;
    previousSearchContext.current = searchContext;
    quoteRequestSequence.current += 1;
    bookingRequestSequence.current += 1;
    setPendingSlot(null);
    setQuotedBooking(null);
    setBookingError("");
    setBookingMessage("");
    setCreatedBookingId(null);
    setAccountHref(null);
  }, [searchContext]);

  useEffect(() => {
    if (calendarIntent) return;
    setError("");
    void api
      .list()
      .then(setItems)
      .catch((reason) =>
        setError(reason instanceof Error ? reason.message : "Unable to load Pitch"),
      );
  }, [api, calendarIntent]);

  async function requestBookingQuote(slot: PitchAvailableSlot) {
    bookingRequestSequence.current += 1;
    const requestSequence = ++quoteRequestSequence.current;
    const requestContext = currentSearchContext.current;
    const key = `${slot.resourceId}:${slot.startsAt}`;
    setPendingSlot(key);
    setBookingError("");
    setBookingMessage("");
    setCreatedBookingId(null);
    setQuotedBooking(null);
    const resumesPaymentByPhone =
      searchParams.get("bookResource") === slot.resourceId &&
      searchParams.get("bookStartsAt") === slot.startsAt &&
      searchParams.get("bookPaymentMethod") === "PAY_BY_PHONE";
    setPaymentMethod(resumesPaymentByPhone ? "PAY_BY_PHONE" : "CASH");
    try {
      const quote = await api.getRentalQuote(slot.place.id, slot.resourceId, {
        startsAt: slot.startsAt,
        durationMinutes: slot.slotDurationMinutes,
      });
      if (
        requestSequence !== quoteRequestSequence.current ||
        requestContext !== currentSearchContext.current
      )
        return;
      if (calendarIntent && !matchesPitchCalendarBookingIntent(searchParams, quote)) {
        setBookingError("The selected session is no longer available. Choose another time.");
        return;
      }
      setQuotedBooking({ slot, quote });
    } catch (reason) {
      if (
        requestSequence === quoteRequestSequence.current &&
        requestContext === currentSearchContext.current
      ) {
        setBookingError(protectedError(reason, "Unable to confirm the current price"));
      }
    } finally {
      if (
        requestSequence === quoteRequestSequence.current &&
        requestContext === currentSearchContext.current
      )
        setPendingSlot(null);
    }
  }

  useEffect(() => {
    if (!selectedCalendarSlot || availabilityLoading || continuedIntent.current === searchContext)
      return;
    continuedIntent.current = searchContext;
    const context = searchContext;
    setAccountHref(null);
    void hoomaApi.identity.meOptional().then(
      (session) => {
        if (currentSearchContext.current !== context) return;
        if (!session?.id) {
          const href = authenticationHref(`/pitch?${searchParams.toString()}`);
          setAccountHref(href);
          if (!href) setBookingError("Sign in to continue this reservation.");
          return;
        }
        void requestBookingQuote(selectedCalendarSlot);
      },
      (reason) => {
        if (currentSearchContext.current === context)
          setBookingError(protectedError(reason, "Unable to check your account"));
      },
    );
  }, [availabilityLoading, searchContext, selectedCalendarSlot, hoomaApi, authenticationHref]);

  async function confirmBooking(selectedPaymentMethod?: PitchBookingPaymentMethod) {
    if (!quotedBooking) return;
    const requestSequence = ++bookingRequestSequence.current;
    const isPaidReservation = quotedBooking.quote.amountMinor > 0;
    if (isPaidReservation && !selectedPaymentMethod) return;
    const { slot } = quotedBooking;
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.set("bookResource", slot.resourceId);
    nextSearchParams.set("bookStartsAt", slot.startsAt);
    if (isPaidReservation && selectedPaymentMethod) {
      nextSearchParams.set("bookPaymentMethod", selectedPaymentMethod);
    } else {
      nextSearchParams.delete("bookPaymentMethod");
    }
    const nextFilters = serializePitchSearchFilters(
      parsePitchSearchFilters(nextSearchParams.toString(), today),
    );
    const requestContext = pitchBookingInteractionContext(
      nextSearchParams,
      nextSearchParams.has("date"),
      nextFilters,
    );
    continuedIntent.current = requestContext;
    previousSearchContext.current = requestContext;
    currentSearchContext.current = requestContext;
    const key = `${slot.resourceId}:${slot.startsAt}`;
    const attempt = {
      placeId: slot.place.id,
      resourceId: slot.resourceId,
      startsAt: slot.startsAt,
      durationMinutes: slot.slotDurationMinutes,
      paymentMethod: isPaidReservation ? (selectedPaymentMethod ?? null) : null,
      expectedAmountMinor: quotedBooking.quote.amountMinor,
      expectedCurrency: quotedBooking.quote.currency,
      ...(calendarIntent
        ? {
            expectedSession: {
              endsAt: quotedBooking.quote.endsAt,
              timeZone: quotedBooking.quote.timeZone,
            },
          }
        : {}),
      userId: null,
    };
    setPendingSlot(key);
    setBookingError("");
    setBookingMessage("");
    setSearchParams(nextSearchParams);
    let submittedAttempt: {
      input: Omit<typeof attempt, "userId"> & { userId: string | null };
      key: string;
    } | null = null;
    try {
      const session = await hoomaApi.identity.meOptional();
      if (
        requestSequence !== bookingRequestSequence.current ||
        requestContext !== currentSearchContext.current
      )
        return;
      const scopedAttempt = { ...attempt, userId: session?.id ?? null };
      if (bookingRecovery.hasUnresolvedAttempt(scopedAttempt)) {
        setBookingError(
          "Check your original reservation before confirming another time that overlaps it.",
        );
        return;
      }
      const idempotencyKey = getOrCreatePitchBookingAttemptKey(
        scopedAttempt,
        getPitchBookingAttemptStorage(),
        bookingAttemptKeys.current,
      );
      submittedAttempt = { input: scopedAttempt, key: idempotencyKey };
      bookingRecovery.rememberAttempt(scopedAttempt, idempotencyKey);
      const created = await api.createBooking(slot.place.id, slot.resourceId, {
        startsAt: slot.startsAt,
        durationMinutes: slot.slotDurationMinutes,
        idempotencyKey,
        expectedAmountMinor: quotedBooking.quote.amountMinor,
        expectedCurrency: scopedAttempt.expectedCurrency,
        ...(scopedAttempt.expectedSession
          ? { expectedSession: scopedAttempt.expectedSession }
          : {}),
        ...(isPaidReservation ? { paymentMethod: selectedPaymentMethod } : {}),
      });
      if (
        requestSequence !== bookingRequestSequence.current ||
        requestContext !== currentSearchContext.current
      ) {
        return;
      }
      if ("kind" in created) {
        if (created.kind === "PRICE_CHANGED") {
          bookingRecovery.rejectChangedQuote(scopedAttempt, idempotencyKey);
          setQuotedBooking({ slot, quote: created.quote });
          setBookingMessage("The price changed. Review the updated quote and confirm again.");
          return;
        }
        throw new Error("Unable to reserve this time");
      }
      bookingRecovery.completeBooking(
        scopedAttempt,
        idempotencyKey,
        created.id,
        isPaidReservation
          ? "Your reservation is reserved unpaid. The venue owner will confirm after receiving payment."
          : "Your reservation is confirmed.",
      );
      const clearedSearchParams = new URLSearchParams(serializePitchSearchFilters(filters));
      const clearedContext = pitchBookingInteractionContext(
        clearedSearchParams,
        clearedSearchParams.has("date"),
        filterQuery,
      );
      previousSearchContext.current = clearedContext;
      currentSearchContext.current = clearedContext;
      setSearchParams(clearedSearchParams, { replace: true });
    } catch (reason) {
      if (
        requestSequence === bookingRequestSequence.current &&
        requestContext === currentSearchContext.current
      ) {
        if (submittedAttempt?.input.userId && isDefinitePitchBookingRejection(reason)) {
          bookingRecovery.rejectChangedQuote(submittedAttempt.input, submittedAttempt.key);
        }
        if (reason instanceof HoomaApiError && reason.code === "PITCH_SLOT_UNAVAILABLE") {
          setQuotedBooking(null);
          setBookingError("The selected time is no longer available. Choose another time.");
          setAvailability((current) =>
            current
              ? {
                  ...current,
                  items: current.items.filter(
                    (item) =>
                      item.resourceId !== slot.resourceId || item.startsAt !== slot.startsAt,
                  ),
                }
              : current,
          );
          void api.searchAvailability({ ...availabilityQuery, limit: 50 }).then(
            (result) => {
              if (requestContext === currentSearchContext.current) setAvailability(result);
            },
            () => {
              /* Keep the definite conflict visible; reopening the picker retries its read. */
            },
          );
        } else setBookingError(protectedError(reason, "Unable to reserve this time"));
      }
    } finally {
      if (
        requestSequence === bookingRequestSequence.current &&
        requestContext === currentSearchContext.current
      )
        setPendingSlot(null);
    }
  }

  const grouped = useMemo(
    () => ({
      OWNER: items.filter((item) => item.directorySource === "OWNER"),
      FANHUB: items.filter((item) => item.directorySource === "FANHUB"),
      LEGACY: items.filter((item) => item.directorySource == null),
    }),
    [items],
  );

  const visibleItems = grouped[activeSource];

  const sourceSummary =
    activeSource === "OWNER"
      ? `${visibleItems.length} ${visibleItems.length === 1 ? "pitch" : "pitches"} in By Owner`
      : activeSource === "FANHUB"
        ? `${visibleItems.length} ${visibleItems.length === 1 ? "pitch" : "pitches"} from FanHub`
        : `${visibleItems.length} ${visibleItems.length === 1 ? "pitch" : "pitches"} with source pending`;

  const bookingFeedback = (
    <>
      {bookingError ? (
        <p className="error" role="alert">
          {bookingError}
        </p>
      ) : null}
      {bookingMessage ? (
        <p className="success" role="status">
          {bookingMessage}
        </p>
      ) : null}
      {createdBookingId ? (
        <Link
          className="pitch-booking-success-link"
          to={`/pitch/bookings/${encodeURIComponent(createdBookingId)}`}
        >
          View reservation details
        </Link>
      ) : null}
    </>
  );

  const recoveryPanel = (
    <PitchBookingAttemptRecovery
      attempts={bookingRecovery.attempts}
      pendingAttemptKey={bookingRecovery.pendingAttemptKey}
      changedQuotes={bookingRecovery.changedQuotes}
      onRetry={(attempt, method) => void bookingRecovery.retryUncertainBooking(attempt, method)}
    />
  );

  const selectedTimeUnavailable =
    searchParams.has("bookResource") &&
    searchParams.has("bookStartsAt") &&
    availability &&
    !availabilityLoading &&
    (calendarIntent
      ? !selectedCalendarSlot
      : !availability.items.some(
          (slot) =>
            slot.resourceId === searchParams.get("bookResource") &&
            slot.startsAt === searchParams.get("bookStartsAt"),
        )) ? (
      <p className="muted" role="status">
        The selected field and time are no longer available. Choose another time to continue.
      </p>
    ) : null;

  const reservationConfirmation = quotedBooking ? (
    <PitchReservationConfirmation
      slot={quotedBooking.slot}
      quote={quotedBooking.quote}
      paymentMethod={paymentMethod}
      onPaymentMethodChange={setPaymentMethod}
      onConfirm={(method) => void confirmBooking(method)}
      onCancel={() => {
        quoteRequestSequence.current += 1;
        bookingRequestSequence.current += 1;
        setPendingSlot(null);
        setQuotedBooking(null);
        if (calendarIntent) navigate(`/pitch/${encodeURIComponent(quotedBooking.slot.place.id)}`);
      }}
      confirming={pendingSlot === `${quotedBooking.slot.resourceId}:${quotedBooking.slot.startsAt}`}
      calendarOrigin={calendarIntent}
    />
  ) : null;

  if (calendarIntent) {
    const step = quotedBooking || createdBookingId ? "Confirm" : "Account";
    return (
      <section className="pitch-page pitch-page--booking">
        <div className="hooma-lane--content">
          <section className="panel pitch-booking-step" aria-labelledby="pitch-booking-step-title">
            <header className="pitch-booking-step__header">
              <h1 id="pitch-booking-step-title">Book a pitch</h1>
              <Link
                className="hooma-outline-control pitch-booking-step__text-action"
                to="/pitch/bookings"
              >
                My bookings
              </Link>
            </header>
            <PitchReservationProgress step={step} />
            {bookingFeedback}
            {availabilityLoading && !quotedBooking ? (
              <p className="status">Checking real availability…</p>
            ) : null}
            {availabilityError ? (
              <p className="error" role="alert">
                {availabilityError}
              </p>
            ) : null}
            {selectedTimeUnavailable}
            {accountHref ? (
              <a
                className="hooma-outline-control hooma-outline-control--primary pitch-booking-step__primary"
                href={accountHref}
              >
                Sign in to continue
              </a>
            ) : null}
            {!quotedBooking ? (
              <Link
                className="hooma-outline-control pitch-booking-step__text-action"
                to={filters.placeId ? `/pitch/${encodeURIComponent(filters.placeId)}` : "/pitch"}
              >
                Choose another time
              </Link>
            ) : null}
            {reservationConfirmation}
          </section>
          {recoveryPanel}
        </div>
      </section>
    );
  }

  return (
    <section className="pitch-page">
      <PageBanner placementId="PITCH_TOP" className="page-banner--pitch" />
      <div className="hooma-lane--content">
        <section className="pitch-availability-search" aria-labelledby="pitch-search-heading">
          <div>
            <p className="pitch-detail-hero__eyebrow">FIND A FIELD</p>
            <h1 id="pitch-search-heading">Search available pitches</h1>
            <p className="muted">
              Availability and prices come from each venue’s current schedule.
            </p>
          </div>
          <PitchSearchBar
            key={filterQuery}
            filters={filters}
            onSearch={(nextFilters) => {
              quoteRequestSequence.current += 1;
              bookingRequestSequence.current += 1;
              setPendingSlot(null);
              setQuotedBooking(null);
              setBookingError("");
              setBookingMessage("");
              setCreatedBookingId(null);
              setSearchParams(serializePitchSearchFilters(nextFilters));
            }}
          />
        </section>
        <div className="pitch-bookings-entry">
          <Link className="pitch-action pitch-action--active" to="/pitch/bookings">
            My bookings
          </Link>
        </div>
      </div>

      <div className="hooma-lane--content">
        {recoveryPanel}
        {!searchActive && (bookingError || bookingMessage || createdBookingId) ? (
          <section className="pitch-availability" aria-live="polite">
            {bookingFeedback}
          </section>
        ) : null}
      </div>

      {searchActive ? (
        <div className="hooma-lane--content">
          <section className="pitch-availability" aria-live="polite">
            {rebookResourceId ? (
              <p className="muted" role="status">
                Rebooking defaults are prefilled. Choose an available time for the same field; the
                current price and reservation rules will be checked again.
                {rebookPreferredStart ? ` Preferred venue time: ${rebookPreferredStart}.` : ""}
              </p>
            ) : null}
            {availabilityLoading ? <p className="status">Checking real availability…</p> : null}
            {availabilityError ? <p className="error">{availabilityError}</p> : null}
            {selectedTimeUnavailable}
            {bookingFeedback}
            {availability && !availabilityLoading && !availabilityError ? (
              <PitchAvailabilityResults
                slots={availability.items.filter(
                  (slot) => !rebookResourceId || slot.resourceId === rebookResourceId,
                )}
                bookingIntent={
                  searchParams.has("bookResource") && searchParams.has("bookStartsAt")
                    ? {
                        resourceId: searchParams.get("bookResource")!,
                        startsAt: searchParams.get("bookStartsAt")!,
                      }
                    : null
                }
                onBook={(slot) => void requestBookingQuote(slot)}
                pending={pendingSlot}
              />
            ) : null}
            {reservationConfirmation}
          </section>
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <a className="pitch-add-action" href="/pitch/new">
          <span aria-hidden="true">+</span>
          Add a Pitch
        </a>
      </div>

      <div className="hooma-lane--nav">
        <div className="pitch-source-tabs" role="tablist" aria-label="Pitch source">
          <button
            type="button"
            role="tab"
            aria-selected={activeSource === "OWNER"}
            className={activeSource === "OWNER" ? "pitch-source-tab is-active" : "pitch-source-tab"}
            onClick={() => setActiveSource("OWNER")}
          >
            <span>By Owner</span>
            <small>{grouped.OWNER.length}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSource === "FANHUB"}
            className={
              activeSource === "FANHUB" ? "pitch-source-tab is-active" : "pitch-source-tab"
            }
            onClick={() => setActiveSource("FANHUB")}
          >
            <span>FanHub</span>
            <small>{grouped.FANHUB.length}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSource === "LEGACY"}
            className={
              activeSource === "LEGACY" ? "pitch-source-tab is-active" : "pitch-source-tab"
            }
            onClick={() => setActiveSource("LEGACY")}
          >
            <span>Source pending</span>
            <small>{grouped.LEGACY.length}</small>
          </button>
        </div>
      </div>

      {error ? (
        <div className="hooma-lane--content">
          <p className="error">{error}</p>
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <div className="pitch-directory-heading">
          <strong>{sourceSummary}</strong>
        </div>
      </div>

      <div className="hooma-lane--content">
        <div className="pitch-directory">
          {visibleItems.map((item) => (
            <PitchTicket item={item} key={item.id} />
          ))}

          {!visibleItems.length && !error ? (
            <div className="pitch-empty panel">
              <h2>No pitches in this section yet</h2>
              <p className="muted">
                {activeSource === "LEGACY"
                  ? "Approved historical pitches with unresolved source will appear here."
                  : "Approved pitches will appear here when available."}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function localDateString(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
