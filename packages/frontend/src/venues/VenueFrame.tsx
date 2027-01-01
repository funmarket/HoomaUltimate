import { useEffect, type PropsWithChildren } from "react";
import { prepareInterfaceOverlay, useHoomaTranslation } from "@hooma/ui/i18n";
import { ChevronLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { AthletesHubTabs } from "../athletes/AthletesHubTabs";
import { PageBanner } from "../page-banner/PageBanner";
import { useVenuesText } from "./use-venues-text";

export function useVenueSharedText(...namespaces: ("athletes" | "play" | "profile" | "places")[]) {
  const { language } = useHoomaTranslation();
  const requested = namespaces.join(",");
  useEffect(() => {
    const entries = requested.split(",") as typeof namespaces;
    for (const namespace of entries) {
      void prepareInterfaceOverlay(namespace, language).catch(() => undefined);
    }
  }, [language, requested]);
}

export function VenueFrame({
  title,
  backTo,
  hub,
  children,
}: PropsWithChildren<{
  readonly title: string;
  readonly backTo?: string;
  readonly hub?: boolean;
}>) {
  const { t } = useVenuesText();
  return (
    <div className="page venues-page">
      {hub ? <PageBanner placementId="ATHLETES_TOP" className="page-banner--athletes-hub" /> : null}
      <div className="hooma-lane--content">
        <header className={hub ? "athletes-hub-title" : "venues-title"}>
          {backTo ? (
            <Link to={backTo} className="venues-back hooma-touch-action" aria-label={t("back")}>
              <ChevronLeft aria-hidden="true" size={20} />
            </Link>
          ) : null}
          <h1 dir="auto">{hub ? "Athletes" : title}</h1>
        </header>
      </div>
      {hub ? (
        <div className="hooma-lane--nav">
          <AthletesHubTabs active="venues" />
        </div>
      ) : null}
      <div className="venues-content hooma-lane--content">{children}</div>
    </div>
  );
}

export function VenueFeedback({
  loading,
  error,
  retry,
}: {
  readonly loading?: boolean;
  readonly error?: string | undefined;
  readonly retry?: (() => void) | undefined;
}) {
  const { t } = useVenuesText();
  if (loading) return <p role="status">{t("loading")}</p>;
  if (!error) return null;
  return (
    <div className="venues-feedback">
      <p role="alert">{error}</p>
      {retry ? (
        <button type="button" className="hooma-touch-action" onClick={retry}>
          {t("retry")}
        </button>
      ) : null}
    </div>
  );
}
