import * as React from "react";
import type { ReactNode } from "react";
import type { RideContext } from "@hooma/contracts/rides";
import {
  CarIcon,
  CrosshairIcon,
  FootballIcon,
  HandRaiseIcon,
  NavigationIcon,
  PinIcon,
} from "../ui/HoomaIcons";
import { contextQuery } from "./RideContextSelector";

type Feature = {
  readonly id: string;
  readonly title: string;
  readonly copy: string;
  readonly icon: ReactNode;
  /** Absent while the shortcut's distinctive rule has no supported implementation yet. */
  readonly href?: string;
};

/**
 * Match Day Ride spans the full width. Then HOOMA Places | Pick Me Up, then the full-width Share a
 * Ride panel (Share a Seat | Request a Ride, the ordinary Offer and Request forms), then On My Way
 * full width. On My Way keeps its own identity: a journey already planned, shared as a lift.
 *
 * A card links only when it enters an existing canonical workflow. Cards without an
 * `href` stay non-interactive until their rule is implemented. Icon colour is assigned
 * by the card id in rides.css through palette roles.
 */
const FEATURES: readonly Feature[] = (() => {
  return [
    {
      id: "matchday",
      title: "Match Day Ride",
      copy: "To the Game",
      href: "/rides/request?context=MATCHDAY&shortcut=match-day",
      icon: <FootballIcon />,
    },
    {
      id: "places",
      title: "HOOMA Places",
      copy: "Your local spots",
      href: "/rides/request?context=GENERAL&shortcut=hooma-places",
      icon: <PinIcon />,
    },
    {
      id: "pickmeup",
      title: "Pick Me Up",
      copy: "I need a lift",
      href: "/rides/request?context=GENERAL&shortcut=pick-me-up",
      icon: <CrosshairIcon />,
    },
    {
      id: "onmyway",
      title: "On My Way",
      copy: "Going that way?",
      href: "/rides/offers/new?context=GENERAL&shortcut=on-my-way",
      icon: <NavigationIcon />,
    },
  ];
})();

/** Terms for the Share a Ride panel, kept together for the pending Ride localization namespace. */
const SHARE_A_RIDE = {
  title: "Share a Ride",
  tagline: "Travel together. Share the journey.",
  seat: { title: "Share a Seat", copy: "I'm driving and have space for others." },
  request: { title: "Request a Ride", copy: "I'm looking for someone to travel with." },
} as const;

function FeatureCard({ feature }: { readonly feature: Feature }) {
  const className = `ride-feature-card ride-feature-card--${feature.id}`;
  const body = (
    <>
      <span className="ride-feature-card__icon" aria-hidden="true">
        {feature.icon}
      </span>
      <span className="ride-feature-card__text">
        <span className="ride-feature-card__title">{feature.title}</span>
        <span className="ride-feature-card__copy">{feature.copy}</span>
      </span>
    </>
  );
  return feature.href ? (
    <a className={className} href={feature.href}>
      {body}
    </a>
  ) : (
    <div className={`${className} ride-feature-card--unavailable`} aria-disabled="true">
      {body}
      <span className="ride-feature-card__status">Coming soon</span>
    </div>
  );
}

/** Share a Seat and Request a Ride enter the ordinary Offer and Request forms in the scoped context. */
function ShareARidePanel({ context }: { readonly context?: RideContext }) {
  const scopedQuery = contextQuery(context);
  return (
    <section className="ride-share-panel" aria-labelledby="ride-share-title">
      <header className="ride-share-panel__header">
        <h2 className="ride-share-panel__title" id="ride-share-title">
          {SHARE_A_RIDE.title}
        </h2>
        <p className="ride-share-panel__tagline">{SHARE_A_RIDE.tagline}</p>
      </header>
      <div className="ride-share-panel__options">
        <a
          className="ride-share-option ride-share-option--seat"
          href={`/rides/offers/new${scopedQuery}`}
        >
          <span className="ride-share-option__icon" aria-hidden="true">
            <CarIcon />
          </span>
          <span className="ride-share-option__text">
            <span className="ride-share-option__title">{SHARE_A_RIDE.seat.title}</span>
            <span className="ride-share-option__copy">{SHARE_A_RIDE.seat.copy}</span>
          </span>
        </a>
        <a
          className="ride-share-option ride-share-option--request"
          href={`/rides/request${scopedQuery}`}
        >
          <span className="ride-share-option__icon" aria-hidden="true">
            <HandRaiseIcon />
          </span>
          <span className="ride-share-option__text">
            <span className="ride-share-option__title">{SHARE_A_RIDE.request.title}</span>
            <span className="ride-share-option__copy">{SHARE_A_RIDE.request.copy}</span>
          </span>
        </a>
      </div>
    </section>
  );
}

export function RideFeatureGrid({ context }: { readonly context?: RideContext }) {
  const [matchday, places, pickmeup, onmyway] = FEATURES;
  return (
    <section className="ride-feature-grid" aria-label="Ride shortcuts">
      {[matchday, places, pickmeup].map((feature) => (
        <FeatureCard feature={feature!} key={feature!.id} />
      ))}
      <ShareARidePanel {...(context ? { context } : {})} />
      <FeatureCard feature={onmyway!} />
    </section>
  );
}
