import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Calendar, ChevronRight, Users } from "lucide-react";
import { footballFormatLabel, footballFormatSchema } from "@hooma/contracts";
import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaFrontend } from "../context";
import { createPlayApi } from "../events/play-api";
import { usePitchText } from "./use-pitch-text";

function gameFormatLabel(value: string | undefined): string {
  const format = footballFormatSchema.safeParse(value);
  return format.success ? footballFormatLabel(format.data) : "";
}

type FeedState =
  | { readonly kind: "loading" }
  | { readonly kind: "error" }
  | { readonly kind: "ready"; readonly items: readonly PublicEvent[] };

/** A bounded read of existing public pickup games at this exact registered Place. */
export function PitchUpcomingGames({ placeId }: { readonly placeId: string }) {
  const { t, language } = usePitchText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPlayApi(transport), [transport]);
  const [state, setState] = useState<FeedState>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });
    void api
      .openMatches({ placeId, limit: 5 })
      .then(({ items }) => {
        if (!Array.isArray(items)) throw new Error("Invalid upcoming game response");
        if (active) setState({ kind: "ready", items });
      })
      .catch(() => {
        if (active) setState({ kind: "error" });
      });
    return () => {
      active = false;
    };
  }, [api, placeId, retry]);
  // Display uses the device zone and the existing application locale, not the venue's scheduling zone.
  const locale = language === "ar" ? "ar-TN-u-nu-latn" : language;
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" });
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return (
    <section className="pitch-upcoming-games" aria-labelledby="pitch-upcoming-heading">
      <h2 id="pitch-upcoming-heading">{t("upcomingPlayGames")}</h2>
      {state.kind === "loading" ? (
        <p role="status" className="pitch-upcoming-games__state">
          {t("loadingPitchGames")}
        </p>
      ) : state.kind === "error" ? (
        <div role="alert" className="pitch-upcoming-games__state">
          <p>{t("pitchGamesLoadError")}</p>
          <button type="button" onClick={() => setRetry((value) => value + 1)}>
            {t("retryPitchGames")}
          </button>
        </div>
      ) : state.items.length === 0 ? (
        <div className="pitch-upcoming-games__state">
          <Calendar size={24} />
          <p>{t("noUpcomingPlayGames")}</p>
        </div>
      ) : (
        <ul className="pitch-upcoming-games__list">
          {state.items.map((game) => (
            <li key={game.id}>
              <Link className="pitch-upcoming-game" to={`/events/${encodeURIComponent(game.id)}`}>
                <span className="pitch-upcoming-game__date">
                  <time dateTime={game.startsAt}>{day.format(new Date(game.startsAt))}</time>
                  <strong>{time.format(new Date(game.startsAt))}</strong>
                </span>
                <span className="pitch-upcoming-game__body">
                  <strong dir="auto">{game.title}</strong>
                  <span>{gameFormatLabel(game.playDetails?.format)}</span>
                  <span>
                    <Users size={14} /> {game._count.rsvps}
                    {game.capacity != null ? ` / ${game.capacity}` : ""}
                  </span>
                </span>
                <ChevronRight size={18} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="pitch-referee-note">{t("pitchRefereeNotice")}</p>
    </section>
  );
}
