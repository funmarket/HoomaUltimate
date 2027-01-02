import { usePitchText } from "./use-pitch-text";
import { ShareIcon } from "../ui/HoomaIcons";
import { HoomaBackIcon } from "@hooma/ui/shell";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchPaymentReceiptAction } from "./PitchPaymentReceiptAction";
import {
  createPitchSharedBookingUrl,
  isPitchBookedNavigationState,
  createPitchPlayContextUrl,
  createPitchRebookSearchUrl,
} from "./pitch-booking-actions";
import { hasMapCoordinates, openStreetMapHref } from "../places/place-map-location";
import { PitchBookingActions } from "./PitchBookingActions";
import { PitchGroupSharePanel } from "./PitchGroupSharePanel";
import { PitchYellowCardNotice } from "./PitchYellowCard";
import { PitchVenueDirections } from "./PitchVenueDirections";
import {
  pitchBookingPrice,
  pitchReservationTimeLabel,
  pitchBookingStateClass,
  pitchBookingStatusLabel,
} from "./pitch-booking-labels";

function securedMessage(booking: PitchBookingReadItem): string {
  return `The venue will call you on ${booking.callbackPhone ?? "your phone"} to confirm. Your time is held until then.`;
}

function stateNote(booking: PitchBookingReadItem): string | null {
  const owner = booking.viewerRole === "OWNER";
  if (booking.status === "ACTIVE" && booking.confirmedAt === null) {
    return owner
      ? "Call the customer, collect payment, then confirm. Until you confirm, this time stays reserved and off the Pitch page."
      : securedMessage(booking);
  }
  if (booking.status === "ACTIVE") {
    return owner
      ? "Confirmed. This time stays reserved for the customer."
      : "The venue confirmed your reservation.";
  }
  if (booking.status === "COMPLETED") {
    return booking.noShowAt
      ? "A no-show was recorded for this reservation."
      : "This game has ended.";
  }
  if (booking.cancelReason === "VENUE_NEVER_CONFIRMED") {
    return "The venue never confirmed this reservation before the game ended. It was not played and is not counted against you.";
  }
  return "This reservation is no longer active and the field time is available again.";
}

export function PitchBookingDetailPage({ bookingId }: { readonly bookingId: string }) {
  const { t, language } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const justBooked = isPitchBookedNavigationState(useLocation().state, bookingId);
  const [booking, setBooking] = useState<PitchBookingReadItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [shareError, setShareError] = useState("");
  const [shareActive, setShareActive] = useState(false);
  // A share the viewer creates or stops is newer than any status read still in flight.
  const shareChangedByViewer = useRef(false);
  const sharable = booking?.viewerRole === "CUSTOMER" && booking.status === "ACTIVE";
  useEffect(() => {
    if (!booking || !sharable) {
      setShareActive(false);
      return;
    }
    let current = true;
    shareChangedByViewer.current = false;
    void api
      .getBookingShareStatus(booking.id)
      .then((status) => current && !shareChangedByViewer.current && setShareActive(status.active))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api, booking, sharable]);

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
    setShareMessage("");
    setShareError("");
    let url: string;
    try {
      const created = await api.createBookingShare(booking.id);
      url = createPitchSharedBookingUrl(created.token, window.location.origin);
      shareChangedByViewer.current = true;
      setShareActive(true);
    } catch (reason) {
      setShareError(protectedError(reason, "Unable to create a share link"));
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "HOOMA Pitch booking", url });
        setShareMessage("Booking shared.");
        return;
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareMessage("Share link copied.");
    } catch {
      setShareError("Unable to share or copy the link on this device.");
    }
  }

  async function stopSharing() {
    if (!booking) return;
    setShareMessage("");
    setShareError("");
    try {
      await api.revokeBookingShare(booking.id);
      shareChangedByViewer.current = true;
      setShareActive(false);
      setShareMessage("Sharing stopped. The old link no longer works.");
    } catch (reason) {
      setShareError(protectedError(reason, "Unable to stop sharing"));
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

  const when = booking
    ? pitchReservationTimeLabel(
        booking.startsAt,
        booking.endsAt,
        booking.place.timeZone,
        language === "ar" ? "ar-TN-u-nu-latn" : language,
      )
    : null;
  // The reserved venue is public, so its in-app driving directions are offered to the customer while the
  // reservation is live and the venue has stored coordinates; otherwise the plain map link remains.
  const showVenueDirections =
    booking !== null &&
    booking.viewerRole === "CUSTOMER" &&
    booking.status === "ACTIVE" &&
    hasMapCoordinates(booking.place);
  const price = booking ? pitchBookingPrice(booking) : "";
  const bookingStatusClass = booking ? pitchBookingStateClass(booking) : "";

  return (
    <div className="hooma-lane--content">
      <section className="pitch-booking-detail-page">
        {justBooked ? (
          <Link className="hooma-back-link" to="/pitch">
            <HoomaBackIcon />
            {t("pitchBack")}
          </Link>
        ) : (
          <Link className="hooma-back-link" to="/pitch/bookings">
            <HoomaBackIcon />
            {t("myBookings")}
          </Link>
        )}
        {loading ? <p role="status">{t("loadingBooking")}</p> : null}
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
                {t("loadReservationDetails")}
              </button>
              <Link to="/pitch/bookings">{t("myBookings")}</Link>
            </div>
          </div>
        ) : error ? (
          <div className="pitch-booking-detail-page__unavailable" role="alert">
            <h1>{t("bookingUnavailable")}</h1>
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
            <p className="pitch-detail-hero__eyebrow">{t("bookingTitle")}</p>
            <div className="pitch-booking-detail-card__heading">
              <div>
                <h1>{booking.place.name}</h1>
                <p>{booking.resource.name}</p>
              </div>
              <span className={`pitch-booking-card__status status-${bookingStatusClass}`}>
                {pitchBookingStatusLabel(booking)}
              </span>
            </div>
            <dl className="pitch-booking-detail-card__facts">
              <div>
                <dt>{t("whenLabel")}</dt>
                <dd>
                  {when?.device}
                  {when?.venue ? (
                    <span className="muted"> · {t("venueTime", { zone: when.venue })}</span>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt>{t("reservationDuration")}</dt>
                <dd>{t("slotMinutes", { minutes: booking.durationMinutes })}</dd>
              </div>
              <div>
                <dt>{t("priceLabel")}</dt>
                <dd>{price}</dd>
              </div>
              <div>
                <dt>{t("paymentArrangement")}</dt>
                <dd>
                  {booking.paymentMethod === "CASH"
                    ? t("cashPayment")
                    : booking.paymentMethod === "PAY_BY_PHONE"
                      ? t("phonePayment")
                      : t("noPaymentRequired")}
                </dd>
              </div>
              <div>
                <dt>{t("venueLabel")}</dt>
                <dd>
                  {booking.place.address}
                  {booking.place.city ? `, ${booking.place.city}` : ""}
                  {showVenueDirections ? null : (
                    <>
                      {" "}
                      <a
                        href={openStreetMapHref(booking.place)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Directions to ${booking.place.name}`}
                      >
                        {t("directionsAction")}
                      </a>
                    </>
                  )}
                </dd>
              </div>
            </dl>

            {showVenueDirections ? <PitchVenueDirections placeId={booking.place.id} /> : null}

            {booking.viewerRole === "OWNER" && booking.customer ? (
              <div className="pitch-booking-detail-card__customer">
                <span>{t("customerLabel")}</span>
                <strong>
                  {booking.customer.displayName ?? booking.customer.username ?? "Customer"}
                </strong>
                {booking.customer.username ? <small>@{booking.customer.username}</small> : null}
              </div>
            ) : null}

            {booking.viewerRole === "OWNER" && booking.customerNoShowWarning ? (
              <PitchYellowCardNotice
                expiresAt={booking.customerNoShowWarning.expiresAt}
                audience="OWNER"
              />
            ) : null}
            <p className="muted">{stateNote(booking)}</p>
            {booking.status === "ACTIVE" && booking.paymentStatus === "UNPAID" ? (
              <p className="pitch-booking-detail-card__payment-note">
                {booking.viewerRole === "OWNER"
                  ? "Mark payment received only after the customer has paid you directly."
                  : "Arrange payment directly with the venue. HOOMA does not process this payment."}
              </p>
            ) : null}
            {booking.paymentStatus === "PAID" ? (
              <p className="success" role="status">
                The venue owner confirmed receipt of payment.
              </p>
            ) : null}
            <PitchBookingActions booking={booking} onChanged={() => void loadBooking()} />
            {booking.viewerRole === "OWNER" ? (
              <PitchPaymentReceiptAction booking={booking} onConfirmed={() => void loadBooking()} />
            ) : null}
            <Link
              className="pitch-booking-detail-card__venue-link"
              to={`/pitch/${booking.place.id}`}
            >
              {t("viewVenueDetails")}
            </Link>
            {booking.viewerRole === "CUSTOMER" && booking.status === "ACTIVE" ? (
              <PitchGroupSharePanel bookingId={booking.id} />
            ) : null}
            <div className="pitch-booking-detail-card__actions">
              {booking.viewerRole === "CUSTOMER" && booking.status === "ACTIVE" ? (
                <button
                  type="button"
                  className="pitch-icon-button"
                  aria-label={t("shareBooking")}
                  onClick={() => void shareBooking()}
                >
                  <ShareIcon size={22} />
                </button>
              ) : null}
              {shareActive ? (
                <button type="button" onClick={() => void stopSharing()}>
                  {t("stopSharing")}
                </button>
              ) : null}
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
                  {t("rebookField")}
                </Link>
              ) : null}
              {booking.playEventId ? (
                <Link
                  className="pitch-action pitch-action--active"
                  to={`/events/${encodeURIComponent(booking.playEventId)}`}
                >
                  {t("viewGame")}
                </Link>
              ) : booking.allowedActions.includes("FIND_PLAYERS") ? (
                <Link
                  className="pitch-action pitch-action--active"
                  to={createPitchPlayContextUrl({
                    bookingId: booking.id,
                    placeId: booking.place.id,
                    startsAt: booking.startsAt,
                    endsAt: booking.endsAt,
                    timeZone: booking.place.timeZone,
                  })}
                >
                  {t("openPlayers")}
                </Link>
              ) : null}
            </div>
            {shareError ? (
              <p className="error" role="alert">
                {shareError}
              </p>
            ) : null}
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
