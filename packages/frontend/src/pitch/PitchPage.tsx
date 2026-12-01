import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type {
  PitchAvailabilitySearchResult,
  PitchAvailableSlot,
  PitchBookingPaymentMethod,
  PitchRentalQuote,
  PublicPitch,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { createPitchApi } from "./api";
import { PitchAvailabilityResults } from "./PitchAvailabilityResults";
import { PitchReservationConfirmation } from "./PitchReservationConfirmation";
import { PitchSearchBar } from "./PitchSearchBar";
import { PitchTicket } from "./PitchTicket";
import { parsePitchSearchFilters, serializePitchSearchFilters } from "./pitch-search-state";

type PitchSource = "OWNER" | "FANHUB" | "LEGACY";

export function PitchPage() {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();
  const today = localDateString();
  const filters = useMemo(() => parsePitchSearchFilters(searchKey, today), [searchKey, today]);
  const filterQuery = serializePitchSearchFilters(filters);
  const searchActive = searchParams.has("date");
  const rebookResourceId = searchParams.get("rebookResourceId");
  const rebookPreferredStart = searchParams.get("rebookPreferredStart");
  const [items, setItems] = useState<PublicPitch[]>([]);
  const [availability, setAvailability] = useState<PitchAvailabilitySearchResult | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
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

  useEffect(() => {
    setError("");
    void api
      .list()
      .then(setItems)
      .catch((reason) =>
        setError(reason instanceof Error ? reason.message : "Unable to load Pitch"),
      );
  }, [api]);

  useEffect(() => {
    if (!searchActive) {
      setAvailability(null);
      setAvailabilityError("");
      return;
    }
    let current = true;
    setAvailabilityLoading(true);
    setAvailabilityError("");
    void api
      .searchAvailability({ ...filters, limit: 50 })
      .then((result) => {
        if (current) setAvailability(result);
      })
      .catch((reason) => {
        if (current)
          setAvailabilityError(
            reason instanceof Error ? reason.message : "Unable to search availability",
          );
      })
      .finally(() => {
        if (current) setAvailabilityLoading(false);
      });
    return () => {
      current = false;
    };
  }, [api, filterQuery, filters, searchActive]);

  async function requestBookingQuote(slot: PitchAvailableSlot) {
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
      setQuotedBooking({ slot, quote });
    } catch (reason) {
      setBookingError(protectedError(reason, "Unable to confirm the current price"));
    } finally {
      setPendingSlot(null);
    }
  }

  async function confirmBooking(selectedPaymentMethod?: PitchBookingPaymentMethod) {
    if (!quotedBooking) return;
    const isPaidReservation = quotedBooking.quote.amountMinor > 0;
    if (isPaidReservation && !selectedPaymentMethod) return;
    const { slot } = quotedBooking;
    const key = `${slot.resourceId}:${slot.startsAt}`;
    setPendingSlot(key);
    setBookingError("");
    setBookingMessage("");
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set("bookResource", slot.resourceId);
      next.set("bookStartsAt", slot.startsAt);
      if (isPaidReservation && selectedPaymentMethod) {
        next.set("bookPaymentMethod", selectedPaymentMethod);
      } else {
        next.delete("bookPaymentMethod");
      }
      return next;
    });
    try {
      const created = await api.createBooking(slot.place.id, slot.resourceId, {
        startsAt: slot.startsAt,
        durationMinutes: slot.slotDurationMinutes,
        idempotencyKey: crypto.randomUUID(),
        expectedAmountMinor: quotedBooking.quote.amountMinor,
        expectedCurrency: quotedBooking.quote.currency,
        ...(isPaidReservation ? { paymentMethod: selectedPaymentMethod } : {}),
      });
      if (!("id" in created)) {
        setQuotedBooking({ slot, quote: created.quote });
        setBookingMessage("The price changed. Review the updated quote and confirm again.");
        return;
      }
      setBookingMessage(
        isPaidReservation
          ? "Your reservation is reserved unpaid. The venue owner will confirm after receiving payment."
          : "Your reservation is confirmed.",
      );
      setCreatedBookingId(created.id);
      setAvailability((current) =>
        current
          ? {
              ...current,
              items: current.items.filter(
                (item) => item.resourceId !== slot.resourceId || item.startsAt !== slot.startsAt,
              ),
            }
          : current,
      );
      setQuotedBooking(null);
      setSearchParams(serializePitchSearchFilters(filters), { replace: true });
    } catch (reason) {
      setBookingError(protectedError(reason, "Unable to reserve this time"));
    } finally {
      setPendingSlot(null);
    }
  }

  const grouped = useMemo(
    () => ({
      OWNER: items.filter((item) => item.place.submissionOrigin === "OWNER"),
      FANHUB: items.filter((item) => item.place.submissionOrigin === "FANHUB"),
      LEGACY: items.filter((item) => item.place.submissionOrigin == null),
    }),
    [items],
  );

  const visibleItems = grouped[activeSource];

  const sourceSummary =
    activeSource === "OWNER"
      ? `${visibleItems.length} ${visibleItems.length === 1 ? "pitch" : "pitches"} from owners`
      : activeSource === "FANHUB"
        ? `${visibleItems.length} ${visibleItems.length === 1 ? "pitch" : "pitches"} from FanHub`
        : `${visibleItems.length} ${visibleItems.length === 1 ? "pitch" : "pitches"} with source pending`;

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
            {quotedBooking ? (
              <PitchReservationConfirmation
                slot={quotedBooking.slot}
                quote={quotedBooking.quote}
                paymentMethod={paymentMethod}
                onPaymentMethodChange={setPaymentMethod}
                onConfirm={(method) => void confirmBooking(method)}
                onCancel={() => setQuotedBooking(null)}
                confirming={
                  pendingSlot === `${quotedBooking.slot.resourceId}:${quotedBooking.slot.startsAt}`
                }
              />
            ) : null}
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
