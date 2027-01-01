import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { VenueListing, VenueOpenMatchCard } from "@hooma/contracts/venues";
import { canOpenVenueMatch, venueAnswerSnapshot } from "@hooma/contracts/venues";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { useVenuesApi } from "./api";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueGuestQuestion } from "./VenueGuestQuestion";
import { VenueFeedback } from "./VenueFrame";
import { venueDateTime, venueError, venueMoney } from "./venue-presentation";
import { venueDetailPath } from "./venue-paths";

export function openMatchHref(match: Pick<VenueOpenMatchCard, "bookingId" | "listingId">) {
  return `${venueDetailPath(match.listingId)}?match=${encodeURIComponent(match.bookingId)}`;
}

function OpenMatchRow({
  match,
  joined,
  onChanged,
}: {
  readonly match: VenueOpenMatchCard;
  readonly joined?: boolean;
  readonly onChanged: () => void;
}) {
  const { t, catalogue, language } = useVenuesText();
  const api = useVenuesApi();
  const { authenticationHref } = useHoomaFrontend();
  const account = useIdentityScope();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Record<string, string | number>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [confirmed, setConfirmed] = useState<VenueOpenMatchCard>();
  const canJoin = match.open && match.remaining > 0 && Date.parse(match.startsAt) > Date.now();
  const signIn = authenticationHref(openMatchHref(match));
  const shareMinor = Math.round(match.totalMinor / match.reservedQuantity);
  async function join() {
    if (pending || !venueAnswerSnapshot(match.participantQuestions, values)) return;
    setPending(true);
    setError("");
    try {
      const result = await api.joinOpenMatch(match.bookingId, { answers: values });
      setConfirmed(result.match);
      setAccepted(true);
      setEditing(false);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      setPending(false);
    }
  }
  async function leave() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await api.leaveOpenMatch(match.bookingId);
      onChanged();
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      setPending(false);
    }
  }
  return (
    <article className="venue-information venue-booking" id={`open-match-${match.bookingId}`}>
      <strong dir="auto">{match.title}</strong>
      <p>
        {venueDateTime(match.startsAt, language)} · {match.optionName}
      </p>
      <p>
        {t(match.status)} · {(confirmed ?? match).remaining} {t("openSpots")}
      </p>
      <p>
        {t("total")}: {venueMoney(match.totalMinor, match.currency, language)} ·{" "}
        {t("estimatedShare")}: {venueMoney(shareMinor, match.currency, language)}
      </p>
      <small>{t("openMatchOrganizerPays")}</small>
      {error ? <p role="alert">{error}</p> : null}
      {joined ? (
        <>
          <Link className="hooma-touch-action" to={openMatchHref(match)}>
            {t("viewListing")}
          </Link>
          {canJoin || (match.status === "CONFIRMED" && Date.parse(match.startsAt) > Date.now()) ? (
            <button
              type="button"
              className="venue-booking-cancel"
              disabled={pending}
              onClick={() => void leave()}
            >
              {t("leaveOpenMatch")}
            </button>
          ) : null}
        </>
      ) : accepted ? (
        <p role="status">{t("openMatchJoined")}</p>
      ) : canJoin ? (
        !account ? (
          signIn ? (
            <Link className="venues-primary" to={signIn}>
              {t("joinOpenSpot")}
            </Link>
          ) : (
            <p>{t("forbidden")}</p>
          )
        ) : editing ? (
          <>
            {match.safety?.minimumAge ? (
              <p>
                {catalogue("Minimum age")}: {match.safety.minimumAge}
              </p>
            ) : null}
            {match.safety?.flags.includes("license") ? (
              <p>{catalogue("License required")}</p>
            ) : null}
            {match.safety?.instructions ? <p dir="auto">{match.safety.instructions}</p> : null}
            {match.participantQuestions.map((question) => (
              <div key={question.id}>
                <h3>{catalogue(question.label)}</h3>
                <VenueGuestQuestion
                  question={question}
                  value={values[question.id]}
                  onChange={(value) =>
                    setValues((previous) => {
                      const next = { ...previous };
                      if (value === undefined) delete next[question.id];
                      else next[question.id] = value;
                      return next;
                    })
                  }
                />
              </div>
            ))}
            <button
              type="button"
              className="venues-primary"
              disabled={pending || !venueAnswerSnapshot(match.participantQuestions, values)}
              onClick={() => void join()}
            >
              {t("joinOpenSpot")}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="venues-primary"
            onClick={() => (match.participantQuestions.length ? setEditing(true) : void join())}
            disabled={pending}
          >
            {t("joinOpenSpot")}
          </button>
        )
      ) : null}
    </article>
  );
}

export function VenueOpenMatches({ listing }: { readonly listing: VenueListing }) {
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const [params] = useSearchParams();
  const matchId = params.get("match");
  const eligible = listing.options.some((option) => canOpenVenueMatch(listing, option));
  const read = useCallback(
    (signal: AbortSignal) => api.openMatches(listing.id, signal),
    [api, listing.id],
  );
  const matches = useVenueRead(eligible ? read : null);
  if (!eligible) return null;
  const visible = matches.value?.matches ?? [];
  return (
    <section className="venues-fields">
      {visible.length || matchId ? <h2>{t("openMatch")}</h2> : null}
      <VenueFeedback
        loading={matches.loading}
        error={matches.error ? t("readError") : undefined}
        retry={matches.retry}
      />
      {matchId && matches.value && !visible.some(({ bookingId }) => bookingId === matchId) ? (
        <p role="status">{t("openMatchUnavailable")}</p>
      ) : null}
      {visible.map((match) => (
        <OpenMatchRow key={match.bookingId} match={match} onChanged={matches.retry} />
      ))}
    </section>
  );
}

/** The one match a notification points to: an invitation, or news about a match already joined. */
export function VenueDeepOpenMatch({ id }: { readonly id: string }) {
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const read = useCallback((signal: AbortSignal) => api.openMatch(id, signal), [api, id]);
  const { value, loading, error, retry } = useVenueRead(read);
  return (
    <section className="venues-fields">
      <VenueFeedback
        loading={loading}
        error={error ? venueError(error, t, "readError") : undefined}
        retry={retry}
      />
      {value ? <OpenMatchRow match={value.match} joined={value.joined} onChanged={retry} /> : null}
    </section>
  );
}

export function JoinedVenueOpenMatches() {
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const read = useCallback((signal: AbortSignal) => api.joinedMatches(signal), [api]);
  const matches = useVenueRead(read);
  return (
    <section className="venues-fields">
      <VenueFeedback
        loading={matches.loading}
        error={matches.error ? t("readError") : undefined}
        retry={matches.retry}
      />
      {matches.value?.matches.length ? <h2>{t("joinedMatches")}</h2> : null}
      {matches.value?.matches.map((match) => (
        <OpenMatchRow key={match.bookingId} match={match} joined onChanged={matches.retry} />
      ))}
    </section>
  );
}
