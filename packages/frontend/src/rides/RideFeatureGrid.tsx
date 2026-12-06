import type { ReactNode } from "react";
import type { RideContext } from "@hooma/contracts/rides";
import { CrosshairIcon, FootballIcon, NavigationIcon, PinIcon, SeatIcon } from "../ui/HoomaIcons";
import { contextQuery } from "./RideContextSelector";

type Feature = {
  readonly id: string;
  readonly title: string;
  readonly copy: string;
  readonly icon: ReactNode;
  /** Absent while the shortcut's distinctive rule has no supported implementation yet. */
  readonly href?: string;
};

const ICON_SIZE = 22;

/**
 * Match Day Ride spans the full width. Then HOOMA Places | Pick Me Up and Offer Seats | On My Way.
 * The ordinary Request form is not a card: Ride Requests and the shortcuts reach it.
 *
 * A card links only when it enters an existing canonical workflow. Cards without an
 * `href` stay non-interactive until their rule is implemented. Icon colour is assigned
 * by the card id in rides.css through palette roles.
 */
function rideFeatures(context?: RideContext): readonly Feature[] {
  const scopedQuery = contextQuery(context);
  return [
    {
      id: "matchday",
      title: "Match Day Ride",
      copy: "Pitches & stadiums",
      href: "/rides/request?context=MATCHDAY&shortcut=match-day",
      icon: <FootballIcon size={ICON_SIZE} />,
    },
    {
      id: "places",
      title: "HOOMA Places",
      copy: "HOOMA destinations",
      href: "/rides/request?context=GENERAL&shortcut=hooma-places",
      icon: <PinIcon size={ICON_SIZE} />,
    },
    {
      id: "pickmeup",
      title: "Pick Me Up",
      copy: "Current GPS pickup",
      href: "/rides/request?context=GENERAL&shortcut=pick-me-up",
      icon: <CrosshairIcon size={ICON_SIZE} />,
    },
    {
      id: "offer",
      title: "Offer Seats",
      copy: "Share available seats",
      href: `/rides/offers/new${scopedQuery}`,
      icon: <SeatIcon size={ICON_SIZE} />,
    },
    {
      id: "onmyway",
      title: "On My Way",
      copy: "Share your journey",
      href: "/rides/offers/new?context=GENERAL&shortcut=on-my-way",
      icon: <NavigationIcon size={ICON_SIZE} />,
    },
  ];
}

export function RideFeatureGrid({ context }: { readonly context?: RideContext }) {
  return (
    <section className="ride-feature-grid" aria-label="Ride shortcuts">
      {rideFeatures(context).map((feature) => {
        const className = `ride-feature-card ride-feature-card--${feature.id}`;
        const body = (
          <>
            <span className="ride-feature-card__icon" aria-hidden="true">
              {feature.icon}
            </span>
            <span className="ride-feature-card__title">{feature.title}</span>
            <span className="ride-feature-card__copy">{feature.copy}</span>
          </>
        );
        return feature.href ? (
          <a className={className} href={feature.href} key={feature.id}>
            {body}
          </a>
        ) : (
          <div
            className={`${className} ride-feature-card--unavailable`}
            aria-disabled="true"
            key={feature.id}
          >
            {body}
            <span className="ride-feature-card__status">Coming soon</span>
          </div>
        );
      })}
    </section>
  );
}
