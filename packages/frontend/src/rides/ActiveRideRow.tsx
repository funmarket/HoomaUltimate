import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { formatRideTime } from "./ride-view-model";
import type { ActiveRide } from "./useActiveRides";

/**
 * One entry for a live accepted Ride. It links to the existing Ride detail, where the private
 * coordination card and Whistle already live; it never carries pickup details or chat content.
 * `actions` (My Rides only) are the owner's existing lifecycle controls, kept inside the same card so
 * an active Ride is shown once.
 */
export function ActiveRideRow({
  ride,
  actions,
}: {
  readonly ride: ActiveRide;
  readonly actions?: ReactNode;
}) {
  const link = (
    <Link className="ride-active-row__link" to={ride.href}>
      <span className="ride-active-row__body">
        <small>{ride.role === "PASSENGER" ? "YOUR RIDE · PASSENGER" : "YOUR RIDE · DRIVER"}</small>
        <strong>{ride.destination}</strong>
        <span>{formatRideTime(ride.departureAt)}</span>
      </span>
      <span className="ride-active-row__cta">Open Ride</span>
    </Link>
  );
  return (
    <div className={actions ? "ride-active-row ride-active-row--actions" : "ride-active-row"}>
      {link}
      {actions ? <div className="ride-active-row__actions">{actions}</div> : null}
    </div>
  );
}
