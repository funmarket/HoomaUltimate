import { CalendarPlus, MessageCircle, Navigation } from "lucide-react";
import { Link } from "react-router-dom";
import { RIDE_CHAT_HASH } from "../ride-chat";
import type { ActiveRide } from "../useActiveRides";
import { addRideToCalendar } from "./ride-calendar";
import { seatsLabel } from "./ride-mine-model";
import { RideRecordCard } from "./RideRecordCard";

/**
 * A live accepted Ride. Messages and private details stay on the Ride itself; the passenger who asked
 * for it also closes it here.
 */
export function ActiveRideCard({
  ride,
  now,
  busy,
  onLifecycle,
}: {
  readonly ride: ActiveRide;
  readonly now: number;
  readonly busy: boolean;
  readonly onLifecycle: (action: "complete" | "cancel") => void;
}) {
  const driver = ride.role === "DRIVER";
  const upcoming = Date.parse(ride.departureAt) > now;
  const seats = seatsLabel(ride.passengerCount);
  return (
    <RideRecordCard
      role={ride.role}
      title={driver ? "Your Ride (Driver)" : "Joining a Ride (Passenger)"}
      status={
        upcoming ? { label: "Confirmed", tone: "good" } : { label: "Time passed", tone: "wait" }
      }
      origin={ride.origin}
      destination={ride.destination}
      departureAt={ride.departureAt}
      seats={driver ? seats : `${seats} (You)`}
      actions={
        <>
          <Link className="ride-record__button" to={`${ride.href}${RIDE_CHAT_HASH}`}>
            <MessageCircle aria-hidden="true" />
            {driver ? "Message Rider" : "Message Driver"}
          </Link>
          {driver || !upcoming ? (
            <Link className="ride-record__button ride-record__button--main" to={ride.href}>
              <Navigation aria-hidden="true" />
              View Ride
            </Link>
          ) : (
            <button
              className="ride-record__button"
              type="button"
              onClick={() => addRideToCalendar(ride)}
            >
              <CalendarPlus aria-hidden="true" />
              Add to Calendar
            </button>
          )}
          {driver ? null : (
            <div className="ride-record__more">
              {upcoming ? <Link to={ride.href}>View Ride</Link> : null}
              <button type="button" disabled={busy} onClick={() => onLifecycle("complete")}>
                Mark fulfilled
              </button>
              <button type="button" disabled={busy} onClick={() => onLifecycle("cancel")}>
                Cancel request
              </button>
            </div>
          )}
        </>
      }
    />
  );
}
