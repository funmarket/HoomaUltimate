import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/**
 * One public Ride in a list: when, what it costs, from where to where, and one line of detail.
 * It shows public fields only, never a driver's name or an exact point.
 */
export function RideTripCard({
  href,
  time,
  terms,
  from,
  destination,
  detail,
  status,
  photo,
}: {
  readonly href: string;
  readonly time: string;
  readonly terms: ReactNode;
  readonly from: string;
  readonly destination: string;
  readonly detail: string;
  readonly status?: string;
  readonly photo?: { readonly src: string; readonly label: string };
}) {
  return (
    <Link className="ride-trip-card" to={href}>
      <span className="ride-trip-card__head">
        <span className="ride-trip-card__time">{time}</span>
        {terms}
      </span>
      <span className="ride-trip-card__body">
        <span className="ride-trip-card__route">
          <span className="ride-trip-card__from" dir="auto">
            {from}
          </span>
          <strong className="ride-trip-card__to" dir="auto">
            {destination}
          </strong>
        </span>
        {photo ? (
          <img className="ride-trip-card__photo" src={photo.src} alt={photo.label} loading="lazy" />
        ) : null}
      </span>
      <span className="ride-trip-card__detail">
        {status ? <span className="ride-trip-card__status">{status}</span> : null}
        <span>{detail}</span>
      </span>
    </Link>
  );
}
