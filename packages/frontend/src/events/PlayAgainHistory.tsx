import { footballFormatLabel, footballFormatSchema } from "@hooma/contracts";
import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { createPlayApi } from "./play-api";
import { playAgainHref } from "./play-event-prefill";

export function PlayAgainHistory() {
  const { t, language } = useHoomaTranslation("play");
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPlayApi(transport), [transport]);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [matches, setMatches] = useState<PublicEvent[] | null>();
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void api.replayHistory(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setMatches(result);
      },
      () => {
        if (!controller.signal.aborted) setMatches(null);
      },
    );
    return () => controller.abort();
  }, [api, open, attempt]);
  const dates = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }),
    [language],
  );
  return (
    <details
      className="play-replay-history"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <svg
          className="play-replay-history__chevron"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="m9 5 7 7-7 7"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>{t("playAgain")}</span>
      </summary>
      {matches === undefined && open ? <p role="status">{t("loadingGames")}</p> : null}
      {matches === null ? (
        <div>
          <p role="alert">{t("loadGamesError")}</p>
          <button
            type="button"
            onClick={() => {
              setMatches(undefined);
              setAttempt((count) => count + 1);
            }}
          >
            {t("retryReferees")}
          </button>
        </div>
      ) : null}
      {matches?.length === 0 ? <p>{t("playAgainEmpty")}</p> : null}
      {matches?.length ? (
        <ul className="play-replay-history__fixtures">
          {matches.map((match) => (
            <li key={match.id}>
              <time dateTime={match.startsAt}>{dates.format(new Date(match.startsAt))}</time>
              <strong>{match.title}</strong>
              <div className="play-replay-history__facts">
                <span>{match.place?.name || match.venueName || t("venuePending")}</span>
                {match.playDetails ? <bdi>{formatName(match.playDetails.format)}</bdi> : null}
                {match.capacity == null ? null : (
                  <bdi>{t("formatPlayerTotal", { count: match.capacity })}</bdi>
                )}
              </div>
              <Link
                className="hooma-outline-control hooma-outline-control--primary"
                to={playAgainHref(match.id)}
              >
                {t("playAgain")}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </details>
  );
}

function formatName(value: string) {
  const format = footballFormatSchema.safeParse(value);
  return format.success ? footballFormatLabel(format.data) : value;
}
