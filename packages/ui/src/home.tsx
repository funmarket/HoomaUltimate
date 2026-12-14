import { HomeGatewayGrid } from "./home/HomeGatewayGrid.js";
import { useHoomaTranslation } from "./i18n/instance.js";

export { HomeGatewayGrid } from "./home/HomeGatewayGrid.js";
export { HOME_GATEWAYS } from "./home/home-gateways.js";

const HOME_GATEWAY_TYPOGRAPHY = `
.home-gateway-title {
  font-family: Georgia, 'Times New Roman', serif;
  line-height: .94;
  letter-spacing: -.045em;
}
`;

export interface HomeGatewayProps {
  readonly onNavigate?: (href: string) => void;
}

export function HomeGateway({ onNavigate }: HomeGatewayProps) {
  const { t } = useHoomaTranslation("home");
  return (
    <>
      <style>{HOME_GATEWAY_TYPOGRAPHY}</style>
      <section>
        <div className="hooma-lane--content">
          <p className="eyebrow">{t("hero.eyebrow")}</p>
          <h2 className="home-gateway-title">{t("hero.title")}</h2>
        </div>
        <div className="hooma-lane--nav">
          <HomeGatewayGrid {...(onNavigate ? { onNavigate } : {})} />
        </div>
      </section>
    </>
  );
}
