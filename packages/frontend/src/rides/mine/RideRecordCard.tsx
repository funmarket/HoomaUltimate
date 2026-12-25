import type { ReactNode } from "react";
import { Calendar, CarFront, Clock, UsersRound } from "lucide-react";
import type { StatusTone } from "./ride-mine-model";

/** "Today, Jan 27", or the weekday when it is another day. */
export function rideDayLabel(value: string, now = Date.now()): string {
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

/** One Ride in My Rides, the same card in every section: whose it is, its route, when and seats. */
export function RideRecordCard({
  role,
  title,
  status,
  origin,
  destination,
  departureAt,
  seats,
  details,
  actions,
}: {
  readonly role: "DRIVER" | "PASSENGER";
  readonly title: string;
  readonly status: { readonly label: string; readonly tone: StatusTone };
  readonly origin: string;
  readonly destination: string;
  readonly departureAt: string;
  readonly seats: string;
  readonly details?: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <article className="ride-record">
      <div className="ride-record__head">
        <span className="ride-record__icon" aria-hidden="true">
          {role === "DRIVER" ? <CarFront /> : <UsersRound />}
        </span>
        <div className="ride-record__title">
          <h3>{title}</h3>
          <p dir="auto">Ride to {destination}</p>
        </div>
        <span className="ride-record__status" data-tone={status.tone}>
          {status.label}
        </span>
      </div>
      <div className="ride-record__route">
        <span className="ride-record__from" dir="auto">
          {origin}
        </span>
        <span className="ride-record__to" dir="auto">
          {destination}
        </span>
      </div>
      <div className="ride-record__facts">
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
      {details ? <div className="ride-record__details">{details}</div> : null}
      {actions ? <div className="ride-record__actions">{actions}</div> : null}
    </article>
  );
}
