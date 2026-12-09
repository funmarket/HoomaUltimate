import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchPaymentReceiptAction } from "./PitchPaymentReceiptAction";
import {
  createPitchBookingShareUrl,
  isPitchBookedNavigationState,
  createPitchPlayContextUrl,
  createPitchRebookSearchUrl,
} from "./pitch-booking-actions";
import { formatPitchHourlyRate } from "./pricing";

function securedMessage(booking: PitchBookingReadItem): string {
  if (booking.paymentStatus === "PAID") return "The venue owner has confirmed your payment.";
  if (booking.paymentStatus === "UNPAID") {
    return "Your reservation is unpaid for now. The venue owner confirms it after receiving your payment.";
  }
  return "This free reservation is confirmed.";
}

function bookingStatus(booking: PitchBookingReadItem): string {
  if (booking.status === "CANCELLED") return "Cancelled";
  if (booking.status === "COMPLETED") return "Completed";
  if (booking.paymentStatus === "PAID") return "Reserved · paid";
  if (booking.paymentStatus === "UNPAID") return "Reserved · unpaid";
  return "Confirmed · free";
}

export function PitchBookingDetailPage({ bookingId }: { readonly bookingId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const justBooked = isPitchBookedNavigationState(useLocation().state, bookingId);
  const [booking, setBooking] = useState<PitchBookingReadItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [shareMessage, setShareMessage] = useState("");

  const loadBooking = useCallback(async () => {
    setError("");
    try {
      setBooking(await api.getBooking(bookingId));
    } catch (reason) {
      setBooking(null);
      setError(protectedError(reason, "Unable to load this booking"));
    } finally {
      setLoading(false);
    }
  }, [api, bookingId, protectedError]);

  async function retryLoad() {
    setLoading(true);
    await loadBooking();
  }

  async function shareBooking() {
    if (!booking) return;
    const url = createPitchBookingShareUrl(booking.id, window.location.origin);
    setShareMessage("");
    if (navigator.share) {
      try {
        await navigator.share({ title: "HOOMA Pitch booking", url });
        setShareMessage("Booking link shared.");
        return;
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareMessage("Private booking link copied.");
    } catch {
      setError("Unable to share or copy the booking link on this device.");
    }
  }

  useEffect(() => {
    let current = true;
    setLoading(true);
    setBooking(null);
    setError("");
    void api
      .getBooking(bookingId)
      .then((result) => {
        if (current) setBooking(result);
      })
      .catch((reason: unknown) => {
        if (current) {
          setBooking(null);
          setError(protectedError(reason, "Unable to load this booking"));
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [api, bookingId, protectedError]);

  const timeZone = booking?.place.timeZone ?? "UTC";
  const startsAt = booking
    ? new Date(booking.startsAt).toLocaleString(undefined, {
        dateStyle: "full",
        timeStyle: "short",
        timeZone,
      })
    : "";
  const endsAt = booking
    ? new Date(booking.endsAt).toLocaleTimeString(undefined, { timeStyle: "short", timeZone })
    : "";
  const price = booking
    ? booking.quotedPriceMinor === 0
      ? "Free"
      : `${formatPitchHourlyRate(booking.quotedPriceMinor, booking.quotedCurrency)} ${booking.quotedCurrency}`
    : "";
  const bookingStatusClass = booking
    ? booking.status === "CANCELLED"
      ? "cancelled"
      : booking.paymentStatus.toLowerCase()
    : "";

  return (
    <div className="hooma-lane--content">
      <section className="pitch-booking-detail-page">
        {justBooked ? (
          <Link className="pitch-back-link" to="/pitch">
            ‹ Pitch
          </Link>
        ) : (
          <Link className="pitch-back-link" to="/pitch/bookings">
            ← My bookings
          </Link>
        )}
        {loading ? <p role="status">Loading booking details…</p> : null}
        {error && justBooked ? (
          // The reservation was created; only reading it back failed. Never read as a failed
          // booking, and never invite a second attempt.
          <div className="pitch-booking-secured" role="status">
            <strong>SPOT Secured</strong>
            <p>
              Your reservation was saved. We could not load its details just now, so there is no
              need to reserve again.
            </p>
            <div className="pitch-booking-secured__actions">
              <button type="button" onClick={() => void retryLoad()}>
                Load reservation details
              </button>
              <Link to="/pitch/bookings">My bookings</Link>
            </div>
          </div>
        ) : error ? (
          <div className="pitch-booking-detail-page__unavailable" role="alert">
            <h1>Booking unavailable</h1>
            <p>{error}</p>
          </div>
        ) : null}
        {booking &&
        justBooked &&
        booking.viewerRole === "CUSTOMER" &&
        booking.status === "ACTIVE" ? (
          <div className="pitch-booking-secured" role="status">
            <strong>SPOT Secured</strong>
            <p>{securedMessage(booking)}</p>
          </div>
        ) : null}
        {booking ? (
          <article className="panel pitch-booking-detail-card">
            <p className="pitch-detail-hero__eyebrow">PITCH RESERVATION</p>
            <div className="pitch-booking-detail-card__heading">
              <div>
                <h1>{booking.place.name}</h1>
                <p>{booking.resource.name}</p>
              </div>
              <span className={`pitch-booking-card__status status-${bookingStatusClass}`}>
                {bookingStatus(booking)}
              </span>
            </div>
            <dl className="pitch-booking-detail-card__facts">
              <div>
                <dt>When</dt>
                <dd>
                  {startsAt}–{endsAt}
                  <span className="muted"> · venue time</span>
                </dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{booking.durationMinutes} minutes</dd>
              </div>
              <div>
                <dt>Price</dt>
                <dd>{price}</dd>
              </div>
              <div>
                <dt>Payment arrangement</dt>
                <dd>
                  {booking.paymentMethod === "CASH"
                    ? "Cash"
                    : booking.paymentMethod === "PAY_BY_PHONE"
                      ? "Payment by phone"
                      : "No payment required"}
                </dd>
              </div>
              <div>
                <dt>Venue</dt>
                <dd>
                  {booking.place.address}
                  {booking.place.city ? `, ${booking.place.city}` : ""}
                </dd>
              </div>
            </dl>

            {booking.viewerRole === "OWNER" && booking.customer ? (
              <div className="pitch-booking-detail-card__customer">
                <span>Customer</span>
                <strong>
                  {booking.customer.displayName ?? booking.customer.username ?? "Customer"}
                </strong>
                {booking.customer.username ? <small>@{booking.customer.username}</small> : null}
              </div>
            ) : null}

            {booking.status === "ACTIVE" && booking.paymentStatus === "UNPAID" ? (
              <div className="pitch-booking-detail-card__payment-note">
                {booking.viewerRole === "OWNER" ? (
                  <p>Confirm only after you receive payment directly from the customer.</p>
                ) : (
                  <p>
                    Arrange payment directly with the venue owner. HOOMA does not process this
                    payment.
                    {booking.paymentMethod === "CASH"
                      ? " Unpaid Cash reservations are cancelled 24 hours before start time."
                      : " The Cash cancellation deadline does not apply to payment by phone."}
                  </p>
                )}
                {booking.viewerRole === "CUSTOMER" && booking.place.phone ? (
                  <a href={`tel:${booking.place.phone.replace(/[^+\d]/g, "")}`}>
                    Contact venue · {booking.place.phone}
                  </a>
                ) : null}
              </div>
            ) : null}
            {booking.paymentStatus === "PAID" ? (
              <p className="success" role="status">
                The venue owner confirmed receipt of payment.
              </p>
            ) : null}
            {booking.status === "CANCELLED" ? (
              <p className="muted" role="status">
                This reservation is no longer active and the field time is available again.
              </p>
            ) : null}
            {booking.viewerRole === "OWNER" ? (
              <PitchPaymentReceiptAction booking={booking} onConfirmed={() => void loadBooking()} />
            ) : null}
            <Link
              className="pitch-booking-detail-card__venue-link"
              to={`/pitch/${booking.place.id}`}
            >
              View venue details
            </Link>
            <div className="pitch-booking-detail-card__actions">
              <button type="button" onClick={() => void shareBooking()}>
                Share private booking link
              </button>
              {booking.viewerRole === "CUSTOMER" && booking.status === "COMPLETED" ? (
                <Link
                  className="pitch-action pitch-action--active"
                  to={createPitchRebookSearchUrl({
                    placeId: booking.place.id,
                    resourceId: booking.resource.id,
                    startsAt: booking.startsAt,
                    endsAt: booking.endsAt,
                    timeZone: booking.place.timeZone,
                  })}
                >
                  Book this field again
                </Link>
              ) : null}
              {booking.allowedActions.includes("FIND_PLAYERS") ? (
                <Link
                  className="pitch-action pitch-action--active"
                  to={createPitchPlayContextUrl({
                    placeId: booking.place.id,
                    startsAt: booking.startsAt,
                    endsAt: booking.endsAt,
                    timeZone: booking.place.timeZone,
                  })}
                >
                  Find players
                </Link>
              ) : null}
            </div>
            {shareMessage ? (
              <p className="success" role="status">
                {shareMessage}
              </p>
            ) : null}
          </article>
        ) : null}
      </section>
    </div>
  );
}
