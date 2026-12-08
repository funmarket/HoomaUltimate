import { formatRideTime } from "./ride-view-model";
import type { ActiveRide } from "./useActiveRides";

/**
 * One compact entry for a live accepted Ride. It links to the existing Ride detail, where the private
 * coordination card and Whistle already live; it never carries pickup details or chat content.
 */
export function ActiveRideRow({ ride }: { readonly ride: ActiveRide }) {
  return (
    <a className="ride-active-row" href={ride.href}>
      <span className="ride-active-row__body">
        <small>{ride.role === "PASSENGER" ? "YOUR RIDE · PASSENGER" : "YOUR RIDE · DRIVER"}</small>
        <strong>{ride.destination}</strong>
        <span>{formatRideTime(ride.departureAt)}</span>
      </span>
      <span className="ride-active-row__cta">Open Ride</span>
    </a>
  );
}
