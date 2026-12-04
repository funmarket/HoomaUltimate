import { Link } from "react-router-dom";
import { PageBanner } from "../page-banner/PageBanner";
import { RideActivity } from "./RideActivity";
import { RideFeatureGrid } from "./RideFeatureGrid";
import { RideControlIcon } from "./RideControlIcon";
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
            <Link className="hooma-outline-control" to="/rides/mine">
              <RideControlIcon name="clock" />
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
        <details className="ride-hub__legacy-posting">
          <summary className="hooma-outline-control">
            <RideControlIcon name="plus" />
            Legacy posting
          </summary>
          <p>
            Use the existing forms to post a legacy ride. These forms do not create Ride products.
          </p>
          <div className="ride-hub__feed-controls">
            <Link className="hooma-outline-control" to="/rides/offers/new">
              Post a legacy offer
            </Link>
            <Link className="hooma-outline-control" to="/rides/request">
              Post a legacy request
            </Link>
          </div>
        </details>
        <RideActivity
          {...(initialSide ? { initialSide } : {})}
          {...(onSideChange ? { onSideChange } : {})}
        />
      </div>
    </section>
  );
}
