import type { RideContext } from "@hooma/contracts/rides";
import { Link } from "react-router-dom";
import { ActiveRideRow } from "../ActiveRideRow";
import { contextQuery } from "../RideContextSelector";
import { useActiveRides } from "../useActiveRides";
import { useRideText } from "../use-ride-text";

/** The question the page asks, the member's live Ride when there is one, and where to go next. */
export function RideHomeHeader({ context }: { readonly context?: RideContext }) {
  const { t } = useRideText();
  const { rides } = useActiveRides();
  return (
    <header className="ride-home-head">
      <div className="ride-home-head__top">
        <h1>{t("whereGoing")}</h1>
        <Link className="ride-home-head__mine" to="/rides/mine">
          {t("myRides")}
        </Link>
      </div>
      {rides.length ? (
        <div className="ride-active-list">
          {rides.map((ride) => (
            <ActiveRideRow key={`${ride.role}:${ride.requestId}`} ride={ride} />
          ))}
        </div>
      ) : null}
      <Link className="ride-where-to" to={`/rides/request${contextQuery(context)}`}>
        {t("whereTo")}
      </Link>
    </header>
  );
}
