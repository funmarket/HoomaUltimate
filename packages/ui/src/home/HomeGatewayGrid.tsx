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
  position: relative;
  display: block;
  min-width: 0;
  width: 100%;
  aspect-ratio: 10 / 13;
  padding: 0;
  border: 0;
  border-radius: clamp(10px, 2vw, 18px);
  background: #0b0b09;
  color: inherit;
  font: inherit;
  text-decoration: none;
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
  transition: transform 140ms ease, filter 140ms ease;
}
.home-gateway-card:hover:not(:disabled) {
  transform: translateY(-2px);
  filter: brightness(1.04);
}
.home-gateway-card:active:not(:disabled) { transform: translateY(0); }
.home-gateway-card--disabled {
  cursor: not-allowed;
  opacity: .78;
}
.home-gateway-card__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.home-gateway-card__title,
.home-gateway-card__subtitle {
  position: absolute;
  left: 50%;
  z-index: 1;
  width: calc(100% - 12px);
  margin: 0;
  text-align: center;
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.home-gateway-card__title {
  top: 58.5%;
  color: #f4f1ea;
  font-size: clamp(15px, 3.2vw, 19px);
  font-weight: 800;
  line-height: 1.05;
  text-shadow: 0 2px 8px rgba(0, 0, 0, .8);
}
.home-gateway-card__subtitle {
  top: 80.5%;
  color: #9cff18;
  font-size: clamp(12px, 2.6vw, 14px);
  font-weight: 700;
  line-height: 1.1;
  text-shadow: 0 2px 8px rgba(0, 0, 0, .85);
}
@media (max-width: 430px) {
  .home-gateway-grid { gap: 6px; }
  .home-gateway-card__title { width: calc(100% - 8px); }
  .home-gateway-card__subtitle { width: calc(100% - 8px); }
}
@media (prefers-reduced-motion: reduce) {
  .home-gateway-card { transition: none; }
}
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
