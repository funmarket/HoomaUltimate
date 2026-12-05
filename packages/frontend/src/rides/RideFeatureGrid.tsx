import type { ReactNode } from "react";
import type { RideContext } from "@hooma/contracts/rides";
import { CarIcon, CrosshairIcon, FuelIcon, PinIcon, RouteIcon } from "../ui/HoomaIcons";
import { contextQuery } from "./RideContextSelector";
import { RideCarPlusIcon, RideMapPinPlusIcon, RideStadiumIcon } from "./RideIcons";

type Feature = {
  readonly id: string;
  readonly className: string;
  readonly icon: ReactNode;
  readonly title: string;
  readonly copy: string;
  /** Absent while the shortcut's distinctive rule has no supported implementation yet. */
  readonly href?: string;
};

/**
 * Two columns, row-major: Match Day Ride | HOOMA Places, Request a Ride | Offer Seats,
 * On My Way | Split Gas, Pick Me Up | Offer Ride Services.
 *
 * A card links only when it enters an existing canonical workflow. Cards without an
 * `href` are presentation only and promise nothing they cannot yet enforce.
 */
export function rideFeatures(context?: RideContext): readonly Feature[] {
  const scopedQuery = contextQuery(context);
  return [
    {
      id: "matchday",
      className: "ride-feature-card--matchday",
      href: "/rides/request?context=MATCHDAY",
      icon: <RideStadiumIcon />,
      title: "Match Day Ride",
      copy: "Pitches & stadiums",
    },
    {
      id: "places",
      className: "ride-feature-card--places",
      icon: <PinIcon size={40} />,
      title: "HOOMA Places",
      copy: "HOOMA destinations",
    },
    {
      id: "request",
      className: "ride-feature-card--request",
      href: `/rides/request${scopedQuery}`,
      icon: <RideMapPinPlusIcon />,
      title: "Request a Ride",
      copy: "Find a lift",
    },
    {
      id: "offer",
      className: "ride-feature-card--offer",
      href: `/rides/offers/new${scopedQuery}`,
      icon: <RideCarPlusIcon />,
      title: "Offer Seats",
      copy: "Share your available seats",
    },
    {
      id: "onmyway",
      className: "ride-feature-card--onmyway",
      icon: <RouteIcon size={40} />,
      title: "On My Way",
      copy: "Share your journey",
    },
    {
      id: "splitgas",
      className: "ride-feature-card--splitgas",
      icon: <FuelIcon size={40} />,
      title: "Split Gas",
      copy: "Share travel costs",
    },
    {
      id: "pickmeup",
      className: "ride-feature-card--pickmeup",
      icon: <CrosshairIcon size={40} />,
      title: "Pick Me Up",
      copy: "Current GPS pickup",
    },
    {
      id: "services",
      className: "ride-feature-card--services",
      icon: <CarIcon size={40} />,
      title: "Offer Ride Services",
      copy: "Offer transportation",
    },
  ];
}

export function RideFeatureGrid({ context }: { readonly context?: RideContext }) {
  return (
    <section className="ride-feature-grid" aria-label="Ride shortcuts">
      {rideFeatures(context).map((feature) => {
        const body = (
          <>
            <span className="ride-feature-card__icon" aria-hidden="true">
              {feature.icon}
            </span>
            <span className="ride-feature-card__title">{feature.title}</span>
            <span className="ride-feature-card__copy">{feature.copy}</span>
            {feature.href ? null : <span className="ride-feature-card__soon">Coming soon</span>}
          </>
        );
        const className = `ride-feature-card ${feature.className}`;
        return feature.href ? (
          <a className={className} href={feature.href} key={feature.id}>
            {body}
          </a>
        ) : (
          <div className={`${className} ride-feature-card--soon`} key={feature.id}>
            {body}
          </div>
        );
      })}
    </section>
  );
}
