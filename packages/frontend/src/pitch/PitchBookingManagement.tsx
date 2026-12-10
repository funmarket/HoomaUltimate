import { useEffect, useMemo, useState } from "react";
import type { PitchBookingReadItem, PitchBookingReadPage } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchPaymentReceiptAction } from "./PitchPaymentReceiptAction";
import { PitchBookingActions } from "./PitchBookingActions";
import { PitchYellowCardNotice } from "./PitchYellowCard";
import {
  pitchBookingPrice,
  pitchBookingStatusLabel,
  pitchBookingWhen,
} from "./pitch-booking-labels";

export function PitchBookingManagement({
  placeId,
  refreshEpoch,
  onChanged,
}: {
  readonly placeId: string;
  readonly refreshEpoch: number;
  readonly onChanged: () => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [page, setPage] = useState<PitchBookingReadPage | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void api
      .listPlaceBookings(placeId, { limit: 50 })
      .then((result) => {
        if (active) setPage(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(protectedError(reason, "Unable to load Pitch bookings"));
      });
    return () => {
      active = false;
    };
  }, [api, placeId, protectedError, refreshEpoch]);

  const items = useMemo(() => {
    const all = page?.items ?? [];
    const pending = all
      .filter((item) => item.status === "ACTIVE" && item.confirmedAt === null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const rest = all
      .filter((item) => !pending.includes(item))
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    return { pending, rest };
  }, [page]);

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
            aria-label={`${items.pending.length} awaiting confirmation`}
          >
            {items.pending.length}
          </span>
        ) : null}
      </h3>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {!page ? (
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
            </>
          ) : (
            <p className="muted">Nothing is waiting for confirmation.</p>
          )}
          {items.rest.length ? <h4>All reservations</h4> : null}
          {items.rest.map(renderItem)}
        </>
      )}
    </section>
  );
}
