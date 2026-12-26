import type { ReactNode } from "react";
import { Calendar, CarFront, Clock, UsersRound } from "lucide-react";
import type { StatusTone } from "../mine/ride-mine-model";

/** "Today, Jan 27", or the weekday when it is another day. */
function rideDayLabel(value: string, now = Date.now()): string {
  const date = new Date(value);
  const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
  return date.toDateString() === new Date(now).toDateString()
    ? `Today, ${day}`
    : new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(date);
}

const timeLabel = (value: string) =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(
    new Date(value),
  );

export function RideStatus({ label, tone }: { readonly label: string; readonly tone: StatusTone }) {
  return (
    <span className="ride-card__status" data-tone={tone}>
      {label}
    </span>
  );
}

/** One Ride, the same card in My Rides and on its own page: whose it is, its route, when and seats. */
export function RideCard({
  role,
  title,
  subtitle,
  photoUrl,
  status,
  origin,
  stops = [],
  destination,
  departureAt,
  seats,
  details,
  actions,
}: {
  readonly role: "DRIVER" | "PASSENGER";
  readonly title: string;
  /** Said under the title in place of the destination. */
  readonly subtitle?: string;
  readonly photoUrl?: string;
  readonly status: { readonly label: string; readonly tone: StatusTone };
  readonly origin: string;
  /** The areas passed on the way, in order. */
  readonly stops?: readonly string[];
  readonly destination: string;
  readonly departureAt: string;
  readonly seats: string;
  readonly details?: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <article className="ride-card">
      <div className="ride-card__head">
        <span className="ride-card__icon" aria-hidden="true">
          {role === "DRIVER" ? <CarFront /> : <UsersRound />}
        </span>
        <div className="ride-card__title">
          <h3>{title}</h3>
          <p dir="auto">{subtitle ?? `Ride to ${destination}`}</p>
        </div>
        <RideStatus {...status} />
      </div>
      {photoUrl ? <img className="ride-card__photo" src={photoUrl} alt="Vehicle" /> : null}
      <div className="ride-card__route">
        <span className="ride-card__from" dir="auto">
          {origin}
        </span>
        {stops.map((stop, index) => (
          <span key={index} className="ride-card__stop" dir="auto">
            {stop}
          </span>
        ))}
        <span className="ride-card__to" dir="auto">
          {destination}
        </span>
      </div>
      <div className="ride-card__facts">
        <span>
          <Calendar aria-hidden="true" />
          {rideDayLabel(departureAt)}
        </span>
        <span>
          <Clock aria-hidden="true" />
          {timeLabel(departureAt)}
        </span>
        <span>
          <UsersRound aria-hidden="true" />
          {seats}
        </span>
      </div>
      {details ? <div className="ride-card__details">{details}</div> : null}
      {actions ? <div className="ride-actions">{actions}</div> : null}
    </article>
  );
}
