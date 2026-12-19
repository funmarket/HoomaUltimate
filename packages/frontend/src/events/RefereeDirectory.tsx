import { useEffect, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { RefereeDirectoryPage } from "@hooma/contracts/profile";
import { useHoomaTranslation } from "@hooma/ui";
import { UserAvatar } from "@hooma/ui/media";
import { useHoomaFrontend } from "../context";
import { createProfileApi } from "../profile-api";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import { refereeHireHref } from "../officiating/referee-hire-path";

export function RefereeDirectory({ ownUsername }: { ownUsername?: string | undefined }) {
  const { t, language } = useHoomaTranslation("play");
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createProfileApi(transport), [transport]);
  const [page, setPage] = useState<RefereeDirectoryPage>({ items: [], nextCursor: null });
  const [cursor, setCursor] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    void api.refereeDirectory(cursor, controller.signal).then(
      (response) => {
        if (controller.signal.aborted) return;
        setPage((current) => ({
          ...response,
          items: cursor
            ? [
                ...new Map(
                  [...current.items, ...response.items].map((item) => [item.username, item]),
                ).values(),
              ]
            : response.items,
        }));
        setLoading(false);
      },
      () => {
        if (controller.signal.aborted) return;
        setFailed(true);
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [api, cursor, attempt]);

  return (
    <div className="hooma-lane--content">
      <section className="play-section" aria-label={t("referees")} aria-busy={loading}>
        {page.items.length > 0 ? (
          <ul className="play-referee-directory">
            {page.items.map((referee) => (
              <li className="play-referee-directory__card" key={referee.username}>
                <span className="play-referee-directory__role" dir="auto">
                  {language === "ar" ? "حكم الماتش" : "Match official"}
                </span>
                <a
                  className="play-referee-directory__profile"
                  href={`/profile/${encodeURIComponent(referee.username)}`}
                  dir="ltr"
                >
                  <UserAvatar
                    src={resolveCanonicalUserPhotoUrl(referee.photoUrl, transport.baseUrl)}
                    displayName={referee.displayName}
                  />
                  <div className="play-referee-directory__identity">
                    <strong dir="auto">{referee.displayName}</strong>
                    <bdi dir="ltr">@{referee.username}</bdi>
                  </div>
                </a>
                {referee.username === ownUsername ? (
                  <a
                    className="hooma-touch-action hooma-touch-action--metallic play-referee-directory__action"
                    href="/referee/center/desk"
                  >
                    {language === "ar" ? "مركز الحكّام" : "Open Referee Center"}
                  </a>
                ) : (
                  <a
                    className="hooma-touch-action hooma-touch-action--metallic play-referee-directory__action"
                    href={refereeHireHref(referee.username)}
                  >
                    {language === "ar" ? "اطلب حكم" : "Hire"}
                    <ArrowRight aria-hidden="true" />
                  </a>
                )}
                <small className="play-referee-directory__signature" aria-hidden="true">
                  HOOMA FOOTBALL
                </small>
              </li>
            ))}
          </ul>
        ) : null}
        {loading ? <p role="status">{t("loadingReferees")}</p> : null}
        {failed ? (
          <div className="play-state panel" role="alert">
            <span>{t("loadRefereesError")}</span>
            <button
              className="play-action play-action--secondary"
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t("retryReferees")}
            </button>
          </div>
        ) : null}
        {!loading && !failed && !page.items.length ? (
          <p className="play-state panel">{t("emptyReferees")}</p>
        ) : null}
        {!loading && !failed && page.nextCursor ? (
          <button
            className="play-action play-action--secondary"
            type="button"
            onClick={() => setCursor(page.nextCursor ?? undefined)}
          >
            {t("moreReferees")}
          </button>
        ) : null}
      </section>
    </div>
  );
}
