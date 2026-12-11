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
          className="pitch-action"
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
    <article className="pitch-booking-management__item" key={booking.id}>
      <div className="pitch-booking-management__summary">
        <strong>
          {booking.resource.name} · {pitchBookingWhen(booking)}
        </strong>
        <p>
          {booking.customer?.displayName ?? booking.customer?.username ?? "Customer"} ·{" "}
          {pitchBookingStatusLabel(booking)}
        </p>
        <p className="muted">
          {pitchBookingPrice(booking)}
          {booking.paymentStatus === "PAID"
            ? " · Paid"
            : booking.paymentStatus === "UNPAID"
              ? " · Unpaid"
              : ""}
        </p>
        {booking.viewerRole === "OWNER" && booking.customerNoShowWarning ? (
          <PitchYellowCardNotice
            expiresAt={booking.customerNoShowWarning.expiresAt}
            audience="OWNER"
          />
        ) : null}
        <a href={`/pitch/bookings/${encodeURIComponent(booking.id)}`}>View booking details</a>
      </div>
      <div className="pitch-booking-management__actions">
        <PitchBookingActions booking={booking} onChanged={onChanged} />
        <PitchPaymentReceiptAction booking={booking} onConfirmed={onChanged} />
      </div>
    </article>
  );

  return (
    <section
      className="panel pitch-booking-management"
      aria-labelledby="pitch-booking-management-title"
    >
      <h3 id="pitch-booking-management-title">
        Needs action
        {items.pending.length ? (
          <span
            className="pitch-booking-management__badge"
            aria-label={`${items.pending.length}${lists.awaitingHasMore ? "+" : ""} awaiting confirmation`}
          >
            {items.pending.length}
            {lists.awaitingHasMore ? "+" : ""}
          </span>
        ) : null}
      </h3>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {!loaded ? (
        <p role="status">Loading reservations…</p>
      ) : items.pending.length + items.rest.length === 0 ? (
        <p className="muted">No reservations yet.</p>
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
            <p className="muted">Nothing is waiting for confirmation.</p>
          )}
          {items.rest.length ? <h4>All reservations</h4> : null}
          {items.rest.map(renderItem)}
          {more("other", lists.otherHasMore)}
        </>
      )}
    </section>
  );
}
