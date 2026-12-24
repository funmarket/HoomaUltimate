import { Link } from "react-router-dom";
import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import { CalendarIcon, ChevronRightIcon, FootballIcon } from "../ui/HoomaIcons";
import {
  pitchBookingPrice,
  pitchBookingStateClass,
  pitchBookingStatusLabel,
  pitchBookingWhen,
} from "./pitch-booking-labels";

export function PitchBookingCard({ booking }: { readonly booking: PitchBookingReadItem }) {
  const stateClass = pitchBookingStateClass(booking);
  const venueMark = Array.from(booking.place.name.trim().split(/\s+/)[0] ?? "")
    .slice(0, 2)
    .join("");
  return (
    <article className="pitch-booking-card">
      <div className="pitch-booking-card__hero">
        <span className="pitch-booking-card__crest" aria-hidden="true">
          <FootballIcon size={25} />
          <span>{venueMark}</span>
        </span>
        <div className="pitch-booking-card__identity">
          <p dir="auto">{booking.place.name}</p>
          <h2 dir="auto">{booking.resource.name}</h2>
        </div>
      </div>
      <div className="pitch-booking-card__body">
        <div className="pitch-booking-card__facts">
          <span>
            <CalendarIcon size={18} />
            <time dateTime={booking.startsAt}>{pitchBookingWhen(booking)}</time>
          </span>
          <span>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span>{booking.durationMinutes} minutes</span>
          </span>
          <span>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <ellipse cx="14" cy="6" rx="7" ry="3" />
              <path d="M21 6v5c0 1.7-3.1 3-7 3m-7-8v3m7 5v4c0 1.7-2.7 3-6 3s-6-1.3-6-3v-4" />
              <ellipse cx="8" cy="14" rx="6" ry="3" />
            </svg>
            <span>{pitchBookingPrice(booking)}</span>
          </span>
        </div>
        <div className="pitch-booking-card__side">
          <span className={`pitch-booking-card__status status-${stateClass}`}>
            {pitchBookingStatusLabel(booking)}
          </span>
          <Link to={`/pitch/bookings/${encodeURIComponent(booking.id)}`}>
            View booking details <ChevronRightIcon size={16} />
          </Link>
        </div>
      </div>
    </article>
  );
}
