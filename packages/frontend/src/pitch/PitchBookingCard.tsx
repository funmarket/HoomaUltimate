import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import { CalendarIcon, ChevronRightIcon, ClockIcon, CoinsIcon } from "../ui/HoomaIcons";
import {
  pitchBookingPrice,
  pitchBookingStateClass,
  pitchBookingStatusLabel,
  pitchBookingWhen,
} from "./pitch-booking-labels";

export function PitchBookingCard({ booking }: { readonly booking: PitchBookingReadItem }) {
  const stateClass = pitchBookingStateClass(booking);
  const banner = booking.place.imageUrl
    ? ({ "--pitch-booking-banner": `url("${booking.place.imageUrl}")` } as CSSProperties)
    : undefined;
  return (
    <article className={`pitch-booking-card pitch-booking-card--${stateClass}`}>
      <div className="pitch-booking-card__banner" style={banner}>
        <p className="pitch-booking-card__venue">{booking.place.name}</p>
        <h2>{booking.resource.name}</h2>
      </div>
      <ul className="pitch-booking-card__facts">
        <li>
          <CalendarIcon size={22} />
          <span>{pitchBookingWhen(booking)}</span>
        </li>
        <li>
          <ClockIcon size={22} />
          <span>{booking.durationMinutes} minutes</span>
        </li>
        <li>
          <CoinsIcon size={22} />
          <span>{pitchBookingPrice(booking)}</span>
        </li>
      </ul>
      <div className="pitch-booking-card__footer">
        <span className={`pitch-booking-card__status status-${stateClass}`}>
          {pitchBookingStatusLabel(booking)}
        </span>
        <Link
          className="pitch-booking-card__link"
          to={`/pitch/bookings/${encodeURIComponent(booking.id)}`}
        >
          View booking details
          <ChevronRightIcon size={20} />
        </Link>
      </div>
    </article>
  );
}
