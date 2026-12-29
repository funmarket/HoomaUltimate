import type { PublicEvent } from "@hooma/contracts/events";
import {
  geographicDistanceKm,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import { useHoomaTranslation } from "@hooma/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createEventApi, type MyEventRsvp } from "./api";
import { whenLabel } from "./open-match-days";

/** One game of the tapped pin: join from here in one tap, or open its page. */
function PopupGame({
  match,
  signedIn,
  from,
}: {
  readonly match: PublicEvent;
  readonly signedIn: boolean;
  readonly from: GeographicCoordinates | undefined;
}) {
  const { t, language } = useHoomaTranslation("play");
  const { transport, authenticationHref, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createEventApi(transport), [transport]);
  const [mine, setMine] = useState<MyEventRsvp | null>(null);
  const [joined, setJoined] = useState<"CONFIRMED" | "WAITLISTED" | null>(null);
  const [checking, setChecking] = useState(signedIn);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    // If it cannot be read, Join stays: the server answers for itself when tapped.
    void api
      .myRsvp(match.id)
      .then((result) => active && setMine(result))
      .catch(() => undefined)
      .finally(() => active && setChecking(false));
    return () => {
      active = false;
    };
  }, [api, match.id, signedIn]);

  const signIn = useCallback(() => {
    const href = authenticationHref(`/events/${match.id}`);
    if (href) window.location.href = href;
    return Boolean(href);
  }, [authenticationHref, match.id]);

  async function join() {
    if (!signedIn && signIn()) return;
    setPending(true);
    setError("");
    try {
      setJoined((await api.join(match.id)).status);
    } catch (reason) {
      if (reason instanceof HoomaApiError && reason.status === 401 && signIn()) return;
      setError(protectedError(reason, t("joinError")));
    } finally {
      setPending(false);
    }
  }

  const rsvp = joined ?? mine?.rsvp?.status ?? null;
  const goingCount = match._count.rsvps + (joined === "CONFIRMED" ? 1 : 0);
  const full = match.capacity !== null && goingCount >= match.capacity;
  const state =
    rsvp === "CONFIRMED" || rsvp === "ATTENDED"
      ? t("youreIn")
      : rsvp === "WAITLISTED"
        ? t("addedWaitlist")
        : mine?.actions.isCreator
          ? t("matchOrganizer")
          : full && !match.waitlistEnabled
            ? t("matchFull")
            : null;
  const when = whenLabel(match.startsAt, language, t("today"), t("tomorrow"));

  const away =
    from && match.mapLocation
      ? t("distanceAway", {
          distance: new Intl.NumberFormat(language, {
            style: "unit",
            unit: "kilometer",
            maximumFractionDigits: 1,
          }).format(geographicDistanceKm(from, match.mapLocation)),
        })
      : "";

  return (
    <article className="play-popup__game">
      <h3 dir="auto">{match.title}</h3>
      <p className="play-popup__when">
        {when.day} · {when.time}
      </p>
      <p className="play-popup__venue" dir="auto">
        {match.place?.name || match.venueName || match.address}
      </p>
      <p>
        {goingCount}
        {match.capacity !== null ? ` / ${match.capacity}` : ""} {t("going")}
        {away ? <span className="play-popup__away">{away}</span> : null}
      </p>
      <div className="play-popup__actions">
        {state ? (
          <strong role="status">{state}</strong>
        ) : checking || mine?.actions.canJoin === false ? null : (
          <button
            type="button"
            className="hooma-outline-control hooma-outline-control--primary"
            disabled={pending}
            onClick={() => void join()}
          >
            {t(pending ? "joining" : "joinNow")}
          </button>
        )}
        <Link className="hooma-outline-control" to={`/events/${match.id}`}>
          {t("visitGame")}
        </Link>
      </div>
      {error ? (
        <p className="play-popup__error" role="alert">
          {error}
        </p>
      ) : null}
    </article>
  );
}

/** What a tapped pin holds, shown on the map itself. */
export function PlayMatchPopup({
  matches,
  approximate,
  signedIn,
  from,
  onClose,
}: {
  readonly matches: readonly PublicEvent[];
  readonly approximate: boolean;
  readonly signedIn: boolean;
  readonly from?: GeographicCoordinates | undefined;
  readonly onClose: () => void;
}) {
  const { t } = useHoomaTranslation("play");
  return (
    <div
      className="play-popup"
      role="dialog"
      aria-label={t("gamesMap")}
      onKeyDown={(event) => event.key === "Escape" && onClose()}
    >
      <button
        type="button"
        className="play-popup__close"
        aria-label={t("closeGame")}
        onClick={onClose}
      >
        ×
      </button>
      {approximate ? <p className="play-popup__approximate">{t("approximateArea")}</p> : null}
      {matches.map((match) => (
        <PopupGame key={match.id} match={match} signedIn={signedIn} from={from} />
      ))}
    </div>
  );
}
