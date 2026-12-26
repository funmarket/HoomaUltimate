import type { RideContext } from "@hooma/contracts/rides";
import { Search } from "lucide-react";
import { Link } from "react-router-dom";
import { contextQuery } from "../RideContextSelector";
import { RidePageHead } from "../RidePageHead";
import { useRideText } from "../use-ride-text";
import { PastRides } from "./PastRides";

/** The question the page asks, where to answer it, and the routes the member already knows. */
export function RideHomeHeader({ context }: { readonly context?: RideContext }) {
  const { t } = useRideText();
  return (
    <div className="ride-home-head">
      <RidePageHead title={t("whereGoing")} backTo="/">
        <Link className="ride-head__action" to="/rides/mine">
          {t("myRides")}
        </Link>
      </RidePageHead>
      <Link className="ride-where-to" to={`/rides/request${contextQuery(context)}`}>
        <Search aria-hidden="true" />
        {t("whereTo")}
      </Link>
      <PastRides />
    </div>
  );
}
