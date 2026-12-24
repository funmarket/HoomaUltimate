import { PlayCatalogPending } from "./PlayCatalogPending";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { EventSharedGame } from "@hooma/contracts/events";
import { useEventApi } from "./useEventApi";

function when(game: EventSharedGame, language: string): string {
  const options = { timeZone: game.timeZone } as const;
  const start = new Date(game.startsAt);
  const day = start.toLocaleDateString(language, { ...options, dateStyle: "full" });
  const from = start.toLocaleTimeString(language, { ...options, timeStyle: "short" });
  if (!game.endsAt) return `${day}, ${from}`;
  const to = new Date(game.endsAt).toLocaleTimeString(language, {
    ...options,
    timeStyle: "short",
  });
  return `${day}, ${from}–${to}`;
}

/** Public, read-only card for a Play game someone chose to share. */
export function EventSharedGamePage({ token }: { readonly token: string }) {
  const { t, ready, language } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const [game, setGame] = useState<EventSharedGame | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setGame(null);
    setMissing(false);
    setFailed(false);
    void eventApi
      .sharedGame(token)
      .then((result) => current && setGame(result))
      .catch((reason: unknown) => {
        if (!current) return;
        if (reason instanceof Error && "status" in reason && reason.status === 404)
          setMissing(true);
        else setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [eventApi, token]);

  if (!ready) return <PlayCatalogPending />;

  return (
    <div className="hooma-lane--content">
      <section className="play-shared-game">
        {missing ? (
          <section className="panel" role="status">
            <h1>{t("gameLinkGone")}</h1>
            <p>{t("shareMayEnd")}</p>
            <Link to="/play">{t("findGameLink")}</Link>
          </section>
        ) : failed ? (
          <section className="panel" role="alert">
            <h1>{t("loadSharedGameError")}</h1>
            <p>{t("checkConnectionAgain")}</p>
          </section>
        ) : !game ? (
          <p role="status">{t("loadingSharedGame")}</p>
        ) : (
          <article className="panel play-shared-game__card">
            <h1>{game.title}</h1>
            <p>{when(game, language)}</p>
            <p className="muted">
              {game.format.replaceAll("_", " ").toLowerCase()} · {game.skillLevel.toLowerCase()}
              {game.placeName ? ` · ${game.placeName}` : ""}
              {game.city ? `, ${game.city}` : ""}
            </p>
            <p className="play-shared-game__state">
              {game.status === "CANCELLED"
                ? t("sharedCancelled")
                : game.status === "COMPLETED"
                  ? t("sharedCompleted")
                  : game.inviteOnly
                    ? t("sharedInviteOnly")
                    : game.spotsLeft === null
                      ? t("sharedOpen")
                      : game.spotsLeft > 0
                        ? t("sharedSpots", { count: game.spotsLeft })
                        : t("sharedFull")}
            </p>
            {game.canJoin && game.eventId ? (
              <Link className="play-event-primary-action" to={`/events/${game.eventId}`}>
                {t("joinGame")}
              </Link>
            ) : null}
          </article>
        )}
      </section>
    </div>
  );
}
