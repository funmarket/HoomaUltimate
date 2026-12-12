import type { MouseEvent } from "react";
import { HomeGatewayIcon } from "./HomeGatewayIcons.js";
import type { HomeGatewayItem } from "./home-gateways.js";
import { useHoomaTranslation } from "../i18n/instance.js";

export interface HomeGatewayCardProps {
  readonly item: HomeGatewayItem;
  readonly onNavigate?: (href: string) => void;
}

/** The feature name (label) is a product name and stays as written; the subtitle is translated. */
function useGatewaySubtitle(item: HomeGatewayItem): string {
  const { t } = useHoomaTranslation("home");
  return t(`gateways.${item.id}`, { defaultValue: item.subtitle });
}

function GatewayContent({ item, subtitle }: { item: HomeGatewayItem; subtitle: string }) {
  return (
    <>
      <HomeGatewayIcon id={item.id} />
      <span className="home-gateway-card__title">{item.label}</span>
      <span className="home-gateway-card__divider" aria-hidden="true" />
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
