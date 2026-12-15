import { useHoomaTranslation } from "@hooma/ui";

/** Only used before Play's English fallback is available; no form is mounted yet. */
export function PlayCatalogPending() {
  const { t } = useHoomaTranslation("common");
  const { unavailable } = useHoomaTranslation("play");
  return (
    <div className="hooma-lane--content">
      <p className="status" role="status">
        {t(unavailable ? "language.screenUnavailable" : "language.screenLoading")}
      </p>
      {unavailable ? (
        <button type="button" onClick={() => window.location.reload()}>
          {t("language.reloadScreen")}
        </button>
      ) : null}
    </div>
  );
}
