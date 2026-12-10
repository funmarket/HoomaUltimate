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
  const field = booking.resource.name;
  const venue = booking.place.name;
  return (
    <article className={`pitch-booking-card pitch-booking-card--${stateClass}`}>
      <div className="pitch-booking-card__top">
        <span className={`pitch-booking-card__status status-${stateClass}`}>
          {pitchBookingStatusLabel(booking)}
        </span>
        <strong className="pitch-booking-card__price">{amount}</strong>
      </div>
      <div className="pitch-booking-card__content">
        <h2>{venue}</h2>
        {field !== venue ? <p className="pitch-booking-card__field">{field}</p> : null}
        <p className="pitch-booking-card__when">{when}</p>
        <p className="muted">{booking.durationMinutes} minutes</p>
      </div>
      <Link
        className="pitch-booking-card__link"
        to={`/pitch/bookings/${encodeURIComponent(booking.id)}`}
      >
        View booking details
      </Link>
    </article>
  );
}
