import type { MouseEvent } from "react";
import type { HomeGatewayId, HomeGatewayItem } from "./home-gateways.js";
import { useHoomaTranslation } from "../i18n/instance.js";

export interface HomeGatewayCardProps {
  readonly item: HomeGatewayItem;
  readonly onNavigate?: (href: string) => void;
}

/** One cacheable same-origin sprite (apps/web/public); artwork only, never links or text. */
const GATEWAY_ARTWORK = "/home-gateways/home-gateways.svg";
const GATEWAY_SYMBOL: Record<HomeGatewayId, string> = {
  hooma: "hooma",
  teams: "teams",
  pitch: "pitch",
  spots: "places",
  ride: "ride",
  requests: "requests",
};

function Artwork({ className, symbol }: { className: string; symbol: string }) {
  return (
    <>
      {(["dark", "light"] as const).map((theme) => (
        <svg
          className={`${className} home-gateway-art--${theme}`}
          aria-hidden="true"
          focusable="false"
          key={theme}
        >
          <use href={`${GATEWAY_ARTWORK}#hg-${symbol}-${theme}`} />
        </svg>
      ))}
    </>
  );
}

/** The feature name (label) is a product name and stays as written; the subtitle is translated. */
function useGatewaySubtitle(item: HomeGatewayItem): string {
  const { t } = useHoomaTranslation("home");
  return t(`gateways.${item.id}`, { defaultValue: item.subtitle });
}

function GatewayContent({ item, subtitle }: { item: HomeGatewayItem; subtitle: string }) {
  return (
    <>
      <Artwork className="home-gateway-card__frame" symbol="frame" />
      <Artwork className="home-gateway-card__icon" symbol={GATEWAY_SYMBOL[item.id]} />
      <span className="home-gateway-card__title">{item.label}</span>
      <Artwork className="home-gateway-card__divider" symbol="divider" />
      <span className="home-gateway-card__subtitle">{subtitle}</span>
    </>
  );
}

export function HomeGatewayCard({ item, onNavigate }: HomeGatewayCardProps) {
  const subtitle = useGatewaySubtitle(item);
  if (item.availability === "coming-soon" || !item.href) {
    return (
      <button
        className="home-gateway-card home-gateway-card--disabled"
        type="button"
        disabled
        aria-label={`${item.label}: ${subtitle}`}
        data-gateway={item.id}
      >
        <GatewayContent item={item} subtitle={subtitle} />
      </button>
    );
  }

  return (
    <a
      className="home-gateway-card"
      href={item.href}
      aria-label={item.label}
      data-gateway={item.id}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (
          !onNavigate ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          (event.currentTarget.target && event.currentTarget.target !== "_self")
        )
          return;
        event.preventDefault();
        onNavigate(item.href!);
      }}
    >
      <GatewayContent item={item} subtitle={subtitle} />
    </a>
  );
}
