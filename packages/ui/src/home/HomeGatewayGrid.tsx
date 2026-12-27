import { HomeGatewayCard } from "./HomeGatewayCard.js";
import { HOME_GATEWAYS } from "./home-gateways.js";
import { useHoomaTranslation } from "../i18n/instance.js";

export interface HomeGatewayGridProps {
  readonly onNavigate?: (href: string) => void;
}

const HOME_GATEWAY_STYLES = `
.home-gateway-section-label {
  margin: 24px 0 0;
  color: var(--app-gold, #e8c36a);
  font-size: var(--hooma-ui-eyebrow, 0.75rem);
  font-weight: 700;
  letter-spacing: .14em;
  text-transform: uppercase;
}
.home-gateway-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(6px, 1.65vw, 19px);
  container-type: inline-size;
  width: 100%;
  margin-top: 10px;
}
.home-gateway-card {
  position: relative;
  isolation: isolate;
  display: grid;
  justify-items: center;
  align-content: start;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: max-content max-content max-content auto;
  width: 100%;
  align-self: stretch;
  min-width: 0;
  min-height: max(48px, 41.4cqw);
  padding: clamp(6px, 2cqw, 20px) 3px clamp(8px, 3cqw, 29px);
  border: 0;
  background: none;
  color: var(--hooma-palette-text-strong);
  font: inherit;
  text-align: center;
  text-decoration: none;
}
.home-gateway-card:focus-visible {
  outline: 2px solid var(--hooma-palette-focus);
  outline-offset: 1px;
}
.home-gateway-card:active:not(:disabled) { opacity: .86; }
.home-gateway-card--disabled { cursor: not-allowed; opacity: .78; }
.home-gateway-card__frame { position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; }
.home-gateway-card__icon { display: block; width: 86%; aspect-ratio: 112 / 103; overflow: visible; pointer-events: none; }
.home-gateway-card__divider { width: 67%; aspect-ratio: 255 / 28; margin-block: clamp(2px, .95cqw, 12px); }
.home-gateway-art--light { display: none; }
:root[data-theme="light"] .home-gateway-art--dark { display: none; }
:root[data-theme="light"] .home-gateway-art--light { display: block; }
.home-gateway-card__title {
  margin-block-start: clamp(2px, .5cqw, 4px);
  font-size: clamp(14px, 4.85cqw, 42px);
  font-weight: 850;
  letter-spacing: -.024em;
  line-height: 1.1;
}
.home-gateway-card__subtitle {
  color: var(--hooma-palette-accent);
  font-size: clamp(10px, 3.15cqw, 28px);
  font-weight: 700;
  line-height: 1.15;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
:root[data-theme="light"] .home-gateway-card__subtitle { color: #008b08; }
`;

export function HomeGatewayGrid({ onNavigate }: HomeGatewayGridProps) {
  const { t } = useHoomaTranslation("home");
  return (
    <>
      <style>{HOME_GATEWAY_STYLES}</style>
      <p className="home-gateway-section-label">{t("quickActions")}</p>
      <div className="home-gateway-grid" aria-label={t("featuresLabel")}>
        {HOME_GATEWAYS.map((item) => (
          <HomeGatewayCard item={item} {...(onNavigate ? { onNavigate } : {})} key={item.id} />
        ))}
      </div>
    </>
  );
}
