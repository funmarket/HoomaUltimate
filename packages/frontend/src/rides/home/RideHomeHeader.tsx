import type { RideContext } from "@hooma/contracts/rides";
import { Search } from "lucide-react";
import { Link } from "react-router-dom";
import { contextQuery } from "../RideContextSelector";
import { useRideText } from "../use-ride-text";
import { PastRides } from "./PastRides";

/** The question the page asks, where to answer it, and the routes the member already knows. */
export function RideHomeHeader({ context }: { readonly context?: RideContext }) {
  const { t } = useRideText();
  return (
    <div className="ride-home-head">
      <div className="ride-home-head__top">
        <h1>{t("whereGoing")}</h1>
        <Link className="ride-home-head__mine" to="/rides/mine">
          {t("myRides")}
        </Link>
      </div>
      <Link className="ride-where-to" to={`/rides/request${contextQuery(context)}`}>
        <Search aria-hidden="true" />
        {t("whereTo")}
      </Link>
      <PastRides />
    </div>
  );
}
