import { Link } from "react-router-dom";
import type { RideTextKey } from "./use-ride-text";
import { useRideText } from "./use-ride-text";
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
  readonly copy: RideTextKey;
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
      copy: "toGame",
      href: "/rides/request?context=MATCHDAY&shortcut=match-day",
      icon: <FootballIcon />,
    },
    {
      id: "places",
      title: "HOOMA Places",
      copy: "localSpots",
      href: "/rides/request?context=GENERAL&shortcut=hooma-places",
      icon: <PinIcon />,
    },
    {
      id: "pickmeup",
      title: "Pick Me Up",
      copy: "needLift",
      href: "/rides/request?context=GENERAL&shortcut=pick-me-up",
      icon: <CrosshairIcon />,
    },
    {
      id: "onmyway",
      title: "On My Way",
      copy: "goingThatWay",
      href: "/rides/offers/new?context=GENERAL&shortcut=on-my-way",
      icon: <NavigationIcon />,
    },
  ];
})();

function FeatureCard({ feature }: { readonly feature: Feature }) {
  const { t } = useRideText();
  const className = `ride-feature-card ride-feature-card--${feature.id}`;
  const body = (
    <>
      <span className="ride-feature-card__icon" aria-hidden="true">
        {feature.icon}
      </span>
      <span className="ride-feature-card__text">
        <span className="ride-feature-card__title">{feature.title}</span>
        <span className="ride-feature-card__copy">{t(feature.copy)}</span>
      </span>
    </>
  );
  return feature.href ? (
    <Link className={className} to={feature.href}>
      {body}
    </Link>
  ) : (
    <div className={`${className} ride-feature-card--unavailable`} aria-disabled="true">
      {body}
      <span className="ride-feature-card__status">{t("comingSoon")}</span>
    </div>
  );
}

/** Share a Seat and Request a Ride enter the ordinary Offer and Request forms in the scoped context. */
function ShareARidePanel({ context }: { readonly context?: RideContext }) {
  const { t } = useRideText();
  const scopedQuery = contextQuery(context);
  return (
    <section className="ride-share-panel" aria-labelledby="ride-share-title">
      <header className="ride-share-panel__header">
        <h2 className="ride-share-panel__title" id="ride-share-title">
          {t("shareRide")}
        </h2>
        <p className="ride-share-panel__tagline">{t("shareTagline")}</p>
      </header>
      <div className="ride-share-panel__options">
        <Link
          className="ride-share-option ride-share-option--seat"
          to={`/rides/offers/new${scopedQuery}`}
        >
          <span className="ride-share-option__icon" aria-hidden="true">
            <CarIcon />
          </span>
          <span className="ride-share-option__text">
            <span className="ride-share-option__title">{t("shareSeat")}</span>
            <span className="ride-share-option__copy">{t("shareSeatCopy")}</span>
          </span>
        </Link>
        <Link
          className="ride-share-option ride-share-option--request"
          to={`/rides/request${scopedQuery}`}
        >
          <span className="ride-share-option__icon" aria-hidden="true">
            <HandRaiseIcon />
          </span>
          <span className="ride-share-option__text">
            <span className="ride-share-option__title">{t("requestRide")}</span>
            <span className="ride-share-option__copy">{t("requestRideCopy")}</span>
          </span>
        </Link>
      </div>
    </section>
  );
}

export function RideFeatureGrid({ context }: { readonly context?: RideContext }) {
  const { t } = useRideText();
  const [matchday, places, pickmeup, onmyway] = FEATURES;
  return (
    <section className="ride-feature-grid" aria-label={t("shortcuts")}>
      {[matchday, places, pickmeup].map((feature) => (
        <FeatureCard feature={feature!} key={feature!.id} />
      ))}
      <ShareARidePanel {...(context ? { context } : {})} />
      <FeatureCard feature={onmyway!} />
    </section>
  );
}
