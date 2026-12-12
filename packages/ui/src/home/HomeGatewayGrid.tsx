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
  --gateway-gap: clamp(6px, 1.65vw, 19px);
  gap: var(--gateway-gap);
  container-type: inline-size;
  width: 100%;
  margin-top: 10px;
}
.home-gateway-card {
  display: grid;
  justify-items: center;
  align-content: start;
  grid-template-rows: auto auto auto 1fr;
  aspect-ratio: 270 / 347;
  block-size: 100%;
  min-width: 0;
  min-height: 44px;
  padding: clamp(6px, 2cqw, 20px) 3px clamp(8px, 3cqw, 29px);
  border: 1px solid transparent;
  border-radius: clamp(10px, 2vw, 20px);
  background: radial-gradient(ellipse at 30% 4%, var(--hooma-palette-surface), color-mix(in srgb, var(--hooma-palette-surface) 30%, var(--app-bg)) 86%);
  --gateway-accent: #b9f322;
  --gateway-divider: #9f9c90;
  color: var(--hooma-palette-text-strong);
  font: inherit;
  text-align: center;
  text-decoration: none;
}
/* One fading seam in each dark grid gutter. */
:root:not([data-theme="light"]) .home-gateway-card { position: relative; }
:root:not([data-theme="light"]) .home-gateway-card:not(:nth-child(3n))::after,
:root:not([data-theme="light"]) .home-gateway-card:nth-child(-n+3)::before {
  content: "";
  position: absolute;
  pointer-events: none;
  box-shadow: 0 0 3px rgb(219 207 167 / 8%);
}
:root:not([data-theme="light"]) .home-gateway-card:not(:nth-child(3n))::after {
  inset-block: 7%;
  inset-inline-start: calc(100% + var(--gateway-gap) / 2);
  inline-size: 1px;
  background: linear-gradient(transparent, #bfb7a33b 51%, #e0d4a530 75%, transparent);
}
:root:not([data-theme="light"]) .home-gateway-card:nth-child(-n+3)::before {
  inset-inline: 6%;
  inset-block-start: calc(100% + var(--gateway-gap) / 2);
  block-size: 1px;
  background: linear-gradient(90deg, transparent, #ddd4aa42 51%, transparent);
}
.home-gateway-card:focus-visible {
  outline: 2px solid var(--hooma-palette-focus);
  outline-offset: 1px;
}
.home-gateway-card:active:not(:disabled) { opacity: .86; }
.home-gateway-card--disabled { cursor: not-allowed; opacity: .78; }
.home-gateway-card__icon { display: block; width: 86%; height: auto; }
.home-gateway-icon--light { display: none; }
.home-gateway-card__title {
  margin-block-start: clamp(2px, .5cqw, 4px);
  font-size: clamp(14px, 4.85cqw, 42px);
  font-weight: 850;
  letter-spacing: -.024em;
  line-height: 1.1;
}
.home-gateway-card__divider {
  position: relative;
  width: 67%;
  height: 1px;
  margin-block: clamp(6px, 1.65cqw, 15px);
  background: linear-gradient(to right, transparent, var(--gateway-divider), transparent);
}
.home-gateway-card__divider::after {
  position: absolute;
  inset: 50% auto auto 50%;
  width: clamp(4px, 1.2cqw, 12px);
  height: clamp(4px, 1.2cqw, 12px);
  background: var(--gateway-accent);
  transform: translate(-50%, -50%) rotate(45deg);
  content: "";
}
.home-gateway-card__subtitle {
  color: var(--gateway-accent);
  font-size: clamp(10px, 3.15cqw, 28px);
  font-weight: 700;
  line-height: 1.15;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
:root[data-theme="light"] .home-gateway-card {
  --gateway-accent: #008b08;
  --gateway-divider: #98aab5;
  background: linear-gradient(150deg, #fff, var(--hooma-palette-surface));
  border-color: #d7dee1;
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
