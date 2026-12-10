import { Link } from "react-router-dom";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import {
  pitchBookingPrice,
  pitchBookingStateClass,
  pitchBookingStatusLabel,
  pitchBookingWhen,
} from "./pitch-booking-labels";

export function PitchBookingCard({ booking }: { readonly booking: PitchBookingReadItem }) {
  const stateClass = pitchBookingStateClass(booking);
  const when = pitchBookingWhen(booking);
  const amount = pitchBookingPrice(booking);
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
          {pitchBookingStatusLabel(booking)}
        </span>
        <Link to={`/pitch/bookings/${encodeURIComponent(booking.id)}`}>View booking details</Link>
      </div>
    </article>
  );
}
