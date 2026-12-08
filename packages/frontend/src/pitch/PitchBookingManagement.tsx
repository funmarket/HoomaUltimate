import { useEffect, useMemo, useState } from "react";
import type { PitchBookingReadItem, PitchBookingReadPage } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchPaymentReceiptAction } from "./PitchPaymentReceiptAction";
import { formatPitchHourlyRate } from "./pricing";

export function PitchBookingManagement({
  placeId,
  refreshEpoch,
  onOperationsChanged,
}: {
  readonly placeId: string;
  readonly refreshEpoch: number;
  readonly onOperationsChanged: () => void;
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

  return (
    <section
      className="panel pitch-booking-management"
      aria-labelledby="pitch-booking-management-title"
    >
      <p className="eyebrow">RESERVATIONS</p>
      <h3 id="pitch-booking-management-title">Booking management</h3>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {page?.items.length ? (
        page.items.map((booking: PitchBookingReadItem) => (
          <article className="pitch-booking-management__item" key={booking.id}>
            <div>
              <strong>
                {booking.resource.name} ·{" "}
                {new Date(booking.startsAt).toLocaleString(undefined, {
                  timeZone: booking.place.timeZone ?? "UTC",
                })}
              </strong>
              <p>
                {booking.customer?.displayName ?? booking.customer?.username ?? "Customer"} ·{" "}
                {booking.paymentMethod?.replaceAll("_", " ") ?? "Free"}
              </p>
              <p className="muted">
                {booking.quotedPriceMinor === 0
                  ? "Free"
                  : `${formatPitchHourlyRate(booking.quotedPriceMinor, booking.quotedCurrency)} ${booking.quotedCurrency}`}
                {booking.paymentStatus === "PAID"
                  ? " · Paid"
                  : booking.paymentStatus === "UNPAID"
                    ? " · Unpaid"
                    : ""}
              </p>
              <a href={`/pitch/bookings/${encodeURIComponent(booking.id)}`}>View booking details</a>
            </div>
            <PitchPaymentReceiptAction booking={booking} onConfirmed={onOperationsChanged} />
          </article>
        ))
      ) : page ? (
        <p className="muted">No bookings yet.</p>
      ) : (
        <p role="status">Loading bookings…</p>
      )}
    </section>
  );
}
