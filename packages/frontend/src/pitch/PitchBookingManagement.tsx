import { usePitchText } from "./use-pitch-text";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import type { PitchApi } from "./api";
import { usePitchReservationLists } from "./usePitchReservationLists";
import { PitchPaymentReceiptAction } from "./PitchPaymentReceiptAction";
import { PitchBookingActions } from "./PitchBookingActions";
import { PitchYellowCardNotice } from "./PitchYellowCard";
import {
  pitchBookingPrice,
  pitchBookingStatusLabel,
  pitchBookingWhen,
} from "./pitch-booking-labels";

export function PitchBookingManagement({
  api,
  placeId,
  refreshEpoch,
  onChanged,
}: {
  readonly api: PitchApi;
  readonly placeId: string;
  readonly refreshEpoch: number;
  readonly onChanged: () => void;
}) {
  const { t } = usePitchText();
  const { protectedError } = useHoomaFrontend();
  const lists = usePitchReservationLists(api, placeId, true, refreshEpoch, protectedError);
  const { loaded, error } = lists;
  const items = { pending: lists.awaiting, rest: lists.other };
  const more = (view: "awaiting" | "other", hasMore: boolean) =>
    hasMore ? (
      <>
        {lists.moreError?.view === view ? (
          <p className="error" role="alert">
            {lists.moreError.message}
          </p>
        ) : null}
        <button
          type="button"
          className="pitch-btn"
          disabled={lists.loadingMore !== null}
          onClick={() => void lists.loadMore(view)}
        >
          {lists.loadingMore === view
            ? "Loading…"
            : lists.moreError?.view === view
              ? "Try again"
              : "Show more"}
        </button>
      </>
    ) : null;

  const renderItem = (booking: PitchBookingReadItem) => (
    <article className="pitch-row pitch-row--block" key={booking.id}>
      <div>
        <strong>{pitchBookingWhen(booking)}</strong>
        <small>
          {booking.resource.name} · {pitchBookingPrice(booking)}
          {booking.paymentStatus === "PAID"
            ? " · Paid"
            : booking.paymentStatus === "UNPAID"
              ? " · Unpaid"
              : ""}
        </small>
        <small>
          {booking.customer?.displayName ?? booking.customer?.username ?? "Customer"} ·{" "}
          {pitchBookingStatusLabel(booking)}
        </small>
      </div>
      {booking.viewerRole === "OWNER" && booking.customerNoShowWarning ? (
        <PitchYellowCardNotice
          expiresAt={booking.customerNoShowWarning.expiresAt}
          audience="OWNER"
        />
      ) : null}
      <a className="pitch-btn" href={`/pitch/bookings/${encodeURIComponent(booking.id)}`}>
        {t("viewBooking")}
      </a>
      <PitchBookingActions booking={booking} onChanged={onChanged} />
      <PitchPaymentReceiptAction booking={booking} onConfirmed={onChanged} />
    </article>
  );

  return (
    <section className="pitch-sheet-fields" aria-label="Reservations">
      {items.pending.length ? (
        <h3>
          {t("manageNeedsAction")}
          <span
            className="pitch-tag"
            aria-label={`${items.pending.length}${lists.awaitingHasMore ? "+" : ""} awaiting confirmation`}
          >
            {items.pending.length}
            {lists.awaitingHasMore ? "+" : ""}
          </span>
        </h3>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {!loaded ? (
        <p role="status">{t("manageLoadingReservations")}</p>
      ) : items.pending.length + items.rest.length === 0 ? (
        <p className="muted">{t("noReservations")}</p>
      ) : (
        <>
          {items.pending.length ? (
            <>
              <p className="muted">
                Call each customer, collect payment and confirm. Reservations hold their time until
                you cancel them.
              </p>
              {items.pending.map(renderItem)}
              {more("awaiting", lists.awaitingHasMore)}
            </>
          ) : (
            <p className="muted">{t("manageNothingWaiting")}</p>
          )}
          {items.rest.length ? <h4>{t("allReservations")}</h4> : null}
          {items.rest.map(renderItem)}
          {more("other", lists.otherHasMore)}
        </>
      )}
    </section>
  );
}
