import { useEffect, useMemo, useState } from "react";
import type { RefereeDirectoryPage } from "@hooma/contracts/profile";
import { useHoomaTranslation } from "@hooma/ui";
import { UserAvatar } from "@hooma/ui/media";
import { useHoomaFrontend } from "../context";
import { createProfileApi } from "../profile-api";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import { refereeHireHref } from "../officiating/referee-hire-path";

export function RefereeDirectory({ ownUsername }: { ownUsername?: string | undefined }) {
  const { t } = useHoomaTranslation("play");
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
              <li key={referee.username}>
                <article className="play-player-card" aria-label={referee.displayName}>
                  <a
                    className="play-player-card__profile-link"
                    href={`/profile/${encodeURIComponent(referee.username)}`}
                    aria-label={t("openPlayerProfile", { name: referee.displayName })}
                  >
                    <span className="play-player-card__portrait" aria-hidden="true">
                      <UserAvatar
                        src={resolveCanonicalUserPhotoUrl(referee.photoUrl, transport.baseUrl)}
                        displayName={referee.displayName}
                      />
                    </span>
                    <span className="play-player-card__identity">
                      <strong dir="auto">{referee.displayName}</strong>
                      <small>
                        <bdi dir="ltr">@{referee.username}</bdi>
                      </small>
                      <span className="play-player-card__meta">
                        <span className="play-looking-badge play-looking-badge--team" dir="auto">
                          <i aria-hidden="true" /> {t("listedReferee")}
                        </span>
                      </span>
                    </span>
                  </a>
                  <div className="play-player-card__actions">
                    {referee.username === ownUsername ? (
                      <a
                        className="play-player-card__action play-player-card__action--offer"
                        href="/referee/center/desk"
                      >
                        {t("openRefereeCenter")}
                      </a>
                    ) : (
                      <a
                        className="play-player-card__action play-player-card__action--offer"
                        href={refereeHireHref(referee.username)}
                      >
                        {t("sendRefereeInvitation")}
                      </a>
                    )}
                  </div>
                </article>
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
