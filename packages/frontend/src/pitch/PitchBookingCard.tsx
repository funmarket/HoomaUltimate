import { Link } from "react-router-dom";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";

function paymentStatus(booking: PitchBookingReadItem): string {
  if (booking.status === "CANCELLED") return "Cancelled";
  if (booking.status === "COMPLETED") return "Completed";
  if (booking.paymentStatus === "PAID") return "Reserved · paid";
  if (booking.paymentStatus === "UNPAID") return "Reserved · unpaid";
  return "Confirmed · free";
}

export function PitchBookingCard({ booking }: { readonly booking: PitchBookingReadItem }) {
  const stateClass =
    booking.status === "CANCELLED" ? "cancelled" : booking.paymentStatus.toLowerCase();
  const when = new Date(booking.startsAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: booking.place.timeZone ?? "UTC",
  });
  const amount =
    booking.quotedPriceMinor === 0
      ? "Free"
      : `${formatPitchHourlyRate(booking.quotedPriceMinor, booking.quotedCurrency)} ${booking.quotedCurrency}`;
  return (
    <article className={`pitch-booking-card pitch-booking-card--${stateClass}`}>
      <div className="pitch-booking-card__content">
        <p className="pitch-booking-card__eyebrow">{booking.place.name}</p>
        <h2>{booking.resource.name}</h2>
        <p>{when}</p>
        <p className="muted">
          {booking.durationMinutes} minutes · {amount}
        </p>
      </div>
      <div className="pitch-booking-card__side">
        <span className={`pitch-booking-card__status status-${stateClass}`}>
          {paymentStatus(booking)}
        </span>
        <Link to={`/pitch/bookings/${encodeURIComponent(booking.id)}`}>View booking details</Link>
      </div>
    </article>
  );
}
