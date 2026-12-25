import { Link } from "react-router-dom";
import type { RideText, RideTextKey } from "./use-ride-text";
import { useRideText } from "./use-ride-text";
import * as React from "react";
import type { ReactNode } from "react";
import type { RideContext } from "@hooma/contracts/rides";
import { Hand, MapPin, Navigation } from "lucide-react";
import { SedanIcon, StadiumIcon, TargetIcon } from "./home/ShortcutIcons";
import { contextQuery } from "./RideContextSelector";

type Feature = {
  readonly id: "matchday" | "seat" | "request" | "places" | "pickmeup" | "onmyway";
  readonly title: string;
  readonly copy: RideTextKey;
  readonly icon: ReactNode;
  readonly href: string;
};

/**
 * The six ways into the two ordinary Ride forms, in the order they are shown: Match Day Ride across
 * the page, Share a Seat beside Request a Ride, then HOOMA Places, Pick Me Up and On My Way. Seat and
 * request keep the page's scope; the other four each carry their own shortcut.
 */
function features(scopedQuery: string, t: RideText): readonly Feature[] {
  return [
    {
      id: "matchday",
      title: "Match Day Ride",
      copy: "toGame",
      href: "/rides/request?context=MATCHDAY&shortcut=match-day",
      icon: <StadiumIcon />,
    },
    {
      id: "seat",
      title: t("shareSeat"),
      copy: "shareSeatShort",
      href: `/rides/offers/new${scopedQuery}`,
      icon: <SedanIcon />,
    },
    {
      id: "request",
      title: t("requestRide"),
      copy: "requestRideShort",
      href: `/rides/request${scopedQuery}`,
      icon: <Hand />,
    },
    {
      id: "places",
      title: "HOOMA Places",
      copy: "localSpots",
      href: "/rides/request?context=GENERAL&shortcut=hooma-places",
      icon: <MapPin />,
    },
    {
      id: "pickmeup",
      title: "Pick Me Up",
      copy: "needLift",
      href: "/rides/request?context=GENERAL&shortcut=pick-me-up",
      icon: <TargetIcon />,
    },
    {
      id: "onmyway",
      title: "On My Way",
      copy: "goingThatWay",
      href: "/rides/offers/new?context=GENERAL&shortcut=on-my-way",
      icon: <Navigation />,
    },
  ];
}

export function RideFeatureGrid({ context }: { readonly context?: RideContext }) {
  const { t } = useRideText();
  return (
    <nav className="ride-feature-grid" aria-label={t("shortcuts")}>
      {features(contextQuery(context), t).map((feature) => (
        <Link
          className={`ride-feature-card ride-feature-card--${feature.id}`}
          to={feature.href}
          key={feature.id}
        >
          {feature.id === "matchday" ? (
            <img
              className="ride-feature-card__art"
              src="/rides/match-day-football.webp"
              width="607"
              height="304"
              alt=""
            />
          ) : null}
          <span className="ride-feature-card__icon" aria-hidden="true">
            {feature.icon}
          </span>
          <span className="ride-feature-card__text">
            <span className="ride-feature-card__title">{feature.title}</span>
            <span className="ride-feature-card__copy">{t(feature.copy)}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
