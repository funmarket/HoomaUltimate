import { Link } from "react-router-dom";
import { PageBanner } from "../page-banner/PageBanner";
import { RideActivity } from "./RideActivity";
import { RideFeatureGrid } from "./RideFeatureGrid";
import { CalendarIcon } from "../ui/HoomaIcons";
import type { RideActivitySide } from "./ride-activity-data";

interface RideHubProps {
  readonly retired?: "anywhere" | "ambiguous" | undefined;
  readonly initialSide?: RideActivitySide | undefined;
  readonly onSideChange?: ((side: RideActivitySide) => void) | undefined;
}

export function RidesPage(props: RideHubProps) {
  return <RideGatewayPage {...props} />;
}

export function RideGatewayPage({ retired, initialSide, onSideChange }: RideHubProps) {
  return (
    <section className="ride-page ride-gateway ride-hub" aria-label="Ride">
      <PageBanner placementId="RIDE_TOP" className="page-banner--ride" />
      <div className="hooma-lane--content ride-hub__content">
        <header>
          <div className="ride-hub__heading">
            <h1>Ride together.</h1>
            <Link className="hooma-outline-control hooma-action" to="/rides/mine">
              <CalendarIcon size={18} />
              My Rides
            </Link>
          </div>
          <p>Less awkward. More Cribbit.</p>
          {retired ? (
            <p role="status">
              {retired === "anywhere"
                ? "Anywhere Ride has been retired. Choose a Ride product below."
                : "This link does not identify a Ride product. Choose one below."}
            </p>
          ) : null}
        </header>
        <RideFeatureGrid />
        <RideActivity
          {...(initialSide ? { initialSide } : {})}
          {...(onSideChange ? { onSideChange } : {})}
        />
      </div>
    </section>
  );
}
