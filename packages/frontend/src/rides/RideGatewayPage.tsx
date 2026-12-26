import type { RideContext } from "@hooma/contracts/rides";
import { RideFeatureGrid } from "./RideFeatureGrid";
import { RideHomeFeeds } from "./home/RideHomeFeeds";
import { RideHomeHeader } from "./home/RideHomeHeader";

export function RidesPage({ context }: { readonly context?: RideContext }) {
  return context ? <RideGatewayPage context={context} /> : <RideGatewayPage />;
}

export function RideGatewayPage({ context }: { readonly context?: RideContext }) {
  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RideHomeHeader {...(context ? { context } : {})} />
        <RideFeatureGrid {...(context ? { context } : {})} />
        <img
          className="ride-banner"
          src="/rides/hooma-ride-banner.webp"
          width="1290"
          height="430"
          alt="HOOMA RIDE"
          loading="lazy"
        />
        <RideHomeFeeds context={context} />
      </section>
    </div>
  );
}
