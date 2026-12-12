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
  font-size: var(--type-caption, 13px);
  font-weight: 700;
  letter-spacing: .14em;
  text-transform: uppercase;
}
.home-gateway-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(7px, 1.8vw, 14px);
  width: 100%;
  margin-top: 10px;
}
.home-gateway-card {
  display: grid;
  justify-items: center;
  align-content: start;
  grid-template-rows: auto auto auto 1fr;
  min-width: 0;
  min-height: 44px;
  padding: clamp(6px, 1.9vw, 18px) 3px clamp(8px, 2.7vw, 24px);
  border: 1px solid transparent;
  border-radius: clamp(10px, 2vw, 20px);
  background: linear-gradient(150deg, color-mix(in srgb, var(--hooma-palette-surface) 62%, var(--app-bg)), var(--app-bg));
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
.home-gateway-card__icon { display: block; width: 84%; max-width: 208px; height: auto; }
.home-gateway-icon--light { display: none; }
.home-gateway-card__title {
  font-size: clamp(14px, 3.75vw, 28px);
  font-weight: 800;
  line-height: 1.1;
}
.home-gateway-card__divider {
  position: relative;
  width: 67%;
  height: 1px;
  margin-block: clamp(7px, 1.65vw, 15px);
  background: linear-gradient(to right, transparent, var(--hooma-palette-outline), transparent);
}
.home-gateway-card__divider::after {
  position: absolute;
  inset: 50% auto auto 50%;
  width: 6px;
  height: 6px;
  background: var(--app-positive);
  transform: translate(-50%, -50%) rotate(45deg);
  content: "";
}
.home-gateway-card__subtitle {
  color: var(--app-positive);
  font-size: clamp(11px, 2.95vw, 19px);
  font-weight: 700;
  line-height: 1.15;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
:root[data-theme="light"] .home-gateway-card {
  background: var(--hooma-palette-surface);
  border-color: color-mix(in srgb, var(--hooma-palette-outline) 24%, transparent);
  box-shadow: 0 3px 6px color-mix(in srgb, var(--hooma-palette-text-strong) 12%, transparent);
}
:root[data-theme="light"] .home-gateway-icon--dark { display: none; }
:root[data-theme="light"] .home-gateway-icon--light { display: inline; }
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
