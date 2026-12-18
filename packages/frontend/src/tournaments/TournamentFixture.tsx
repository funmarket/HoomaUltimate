import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type MouseEvent,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { TeamMatchCard } from "@hooma/ui/team";
import {
  tournamentVenueSelectionSchema,
  type TournamentVenueSelection,
} from "@hooma/contracts/tournaments";
import {
  TournamentVenueField,
  useTournamentVenueCopy,
  venueSelection,
} from "./TournamentVenueField";
import type {
  TournamentDetail,
  TournamentMatch,
  TournamentResultRevision,
  TournamentViewerTeamStats,
} from "@hooma/contracts/tournaments";
import { useIdentityScope } from "../identity-scope";
import { useHoomaTranslation } from "@hooma/ui";
import { instantToZonedInput } from "../time/zoned-wall-time";
import { fixtureRoundLabel, formatKickoff, viewerTimeZone } from "./tournament-format";
import { RefereeBoardPanel, type FixturePresentation } from "../officiating/RefereeBoardPanel";
import type { RefereeBoardApi } from "../officiating/api";
import { readHireCandidate } from "../officiating/referee-hire-path";
import { TournamentLineupFreeze, type LineupFreezeApi } from "./TournamentLineupFreeze";
import {
  TournamentBroadcastStats,
  TournamentTeamTotals,
  TournamentTeamTotalsDetails,
} from "./TournamentTeamTotals";
import { readFixtureReturn, readReturnState } from "./tournament-navigation";
import { matchKind, matchStatus } from "./tournament-bracket";

type Tool = "fixture" | "result" | "history" | null;
type Scores = [number, number, number | null, number | null];
type Side = { id: string; name: string; badgeUrl: string | null } | null;

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="hooma-field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={99}
        step={1}
        value={value}
        required
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/** Opened fresh from the saved fixture each time, so it never carries values from an earlier edit. */
function ScheduleForm({
  match,
  busy,
  error,
  onSave,
}: {
  match: TournamentMatch;
  busy: boolean;
  error: string;
  onSave: (
    localTime: string | undefined,
    venue: TournamentVenueSelection | null | undefined,
  ) => Promise<boolean>;
}) {
  const viewer = viewerTimeZone();
  const saved = match.scheduledAt ? instantToZonedInput(match.scheduledAt, viewer.zone) : "";
  const [when, setWhen] = useState(saved);
  const originalVenue = venueSelection(match.venue, match.venueLabel);
  const [venue, setVenue] = useState(originalVenue);
  const timeChanged = Boolean(when && when !== saved);
  const selection = tournamentVenueSelectionSchema.nullable().safeParse(venue);
  const venueChanged =
    selection.success && JSON.stringify(selection.data) !== JSON.stringify(originalVenue);
  return (
    <form
      className="tournaments-tool"
      onSubmit={(event) => {
        event.preventDefault();
        if (!selection.success || (!timeChanged && !venueChanged)) return;
        void onSave(timeChanged ? when : undefined, venueChanged ? selection.data : undefined);
      }}
    >
      <label className="hooma-field">
        <span>Kick-off</span>
        <input
          type="datetime-local"
          value={when}
          disabled={!viewer.known}
          onChange={(e) => setWhen(e.target.value)}
        />
      </label>
      <TournamentVenueField value={venue} onChange={setVenue} saved={match.venue} disabled={busy} />
      {error ? (
        <p className="error-box" role="alert">
          {error}
        </p>
      ) : null}
      {!viewer.known ? (
        <p className="muted">
          This device does not report a time zone, so kick-off cannot be set here.
        </p>
      ) : null}
      <button
        className="primary"
        type="submit"
        disabled={busy || !selection.success || (!timeChanged && !venueChanged)}
      >
        Save fixture
      </button>
    </form>
  );
}

/** Records a first result, or (with `correcting`) an authorized correction that needs a reason. */
function ResultForm({
  match,
  home,
  away,
  league,
  correcting,
  busy,
  error,
  onSave,
}: {
  match: TournamentMatch;
  home: Side;
  away: Side;
  /** A league has no shootout: a level score is a confirmed draw with no winner. */
  league: boolean;
  correcting: boolean;
  busy: boolean;
  error: string;
  onSave: (scores: Scores, reason: string | null) => Promise<boolean>;
}) {
  const [homeScore, setHomeScore] = useState(String(match.homeScore ?? 0));
  const [awayScore, setAwayScore] = useState(String(match.awayScore ?? 0));
  const [homePens, setHomePens] = useState(String(match.homePenalties ?? ""));
  const [awayPens, setAwayPens] = useState(String(match.awayPenalties ?? ""));
  const [reason, setReason] = useState("");
  const level = homeScore === awayScore && homeScore !== "";
  // Penalties exist only in a knockout; a league draw is recorded as a level score.
  const shootout = level && !league;
  const penaltiesValid =
    !shootout || (homePens !== "" && awayPens !== "" && Number(homePens) !== Number(awayPens));
  const changed =
    Number(homeScore) !== match.homeScore ||
    Number(awayScore) !== match.awayScore ||
    (shootout &&
      (Number(homePens) !== match.homePenalties || Number(awayPens) !== match.awayPenalties)) ||
    (!shootout && match.homePenalties !== null);
  function submit(event: FormEvent) {
    event.preventDefault();
    void onSave(
      [
        Number(homeScore),
        Number(awayScore),
        shootout ? Number(homePens) : null,
        shootout ? Number(awayPens) : null,
      ],
      correcting ? reason.trim() : null,
    );
  }
  return (
    <form className="tournaments-tool" onSubmit={submit}>
      <div className="tournaments-scores">
        <NumberField label={home?.name ?? ""} value={homeScore} onChange={setHomeScore} />
        <NumberField label={away?.name ?? ""} value={awayScore} onChange={setAwayScore} />
      </div>
      {shootout ? (
        <div className="tournaments-scores">
          <NumberField
            label={`${home?.name ?? ""} penalties`}
            value={homePens}
            onChange={setHomePens}
          />
          <NumberField
            label={`${away?.name ?? ""} penalties`}
            value={awayPens}
            onChange={setAwayPens}
          />
        </div>
      ) : null}
      {correcting ? (
        <label className="hooma-field">
          <span>Reason for the correction</span>
          <input
            value={reason}
            maxLength={300}
            required
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      ) : null}
      {error ? (
        <p className="error-box" role="alert">
          {error}
        </p>
      ) : null}
      <button
        className="primary"
        type="submit"
        disabled={busy || !penaltiesValid || (correcting && (!changed || reason.trim().length < 3))}
      >
        {correcting ? "Save correction" : "Record result"}
      </button>
    </form>
  );
}

/** Reads the history when opened and again whenever the match is corrected; superseded reads are discarded. */
function ResultHistory({
  revisions,
  load,
}: {
  revisions: number;
  load: (signal: AbortSignal) => Promise<TournamentResultRevision[]>;
}) {
  const { language } = useHoomaTranslation();
  const [history, setHistory] = useState<TournamentResultRevision[] | null>(null);
  const [failed, setFailed] = useState(false);
  const read = useRef(load);
  read.current = load;
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    read.current(controller.signal).then(
      (items) => !controller.signal.aborted && setHistory(items),
      () => !controller.signal.aborted && setFailed(true),
    );
    return () => controller.abort();
  }, [revisions]);
  if (failed) return <p className="muted">Could not load the history.</p>;
  if (!history) return <p className="muted">Loading…</p>;
  return (
    <ol className="tournaments-history" aria-label="Result history">
      {history.map((revision) => (
        <li key={revision.revision}>
          <strong>
            {revision.homeScore}-{revision.awayScore}
            {revision.homePenalties !== null && revision.awayPenalties !== null
              ? ` (pens ${revision.homePenalties}-${revision.awayPenalties})`
              : ""}
          </strong>
          <span>
            {revision.revision === 1 ? "Original result" : revision.reason} ·{" "}
            {formatKickoff(revision.recordedAt)} ·{" "}
            {resultSourceLabel(revision.source, language === "ar")}
          </span>
        </li>
      ))}
    </ol>
  );
}

function resultSourceLabel(source: TournamentMatch["resultSource"], isArabic: boolean) {
  switch (source) {
    case "OFFICIAL":
      return isArabic ? "نتيجة ثبّتها الحكم" : "Referee-confirmed result";
    case "MANUAL":
      return isArabic ? "نتيجة مدخّلة يدويًا" : "Manually recorded score";
    default:
      return isArabic ? "مصدر النتيجة غير مسجّل" : "Score source not recorded";
  }
}

/** One fixture in the Teams match-card presentation; scheduling and results stay secondary tools. */
export function TournamentFixture({
  match,
  tournament,
  totalRounds,
  entries,
  busy,
  error,
  loadHistory,
  loadTeamFacts,
  onSchedule,
  onResult,
  referee,
  lineup,
}: {
  match: TournamentMatch;
  tournament: TournamentDetail;
  totalRounds: number;
  entries: ReadonlyMap<string, TournamentDetail["entries"][number]>;
  busy: boolean;
  /** Why the last save on this fixture failed; shown beside the editor that caused it. */
  error: string;
  loadHistory: (signal: AbortSignal) => Promise<TournamentResultRevision[]>;
  /** Viewer-safe aggregate only; the server never returns individual fact rows here. */
  loadTeamFacts?: (signal: AbortSignal) => Promise<TournamentViewerTeamStats>;
  /** Resolves true once saved, so the editor can close; false keeps it open for another attempt. */
  onSchedule: (
    localTime: string | undefined,
    venue: TournamentVenueSelection | null | undefined,
  ) => Promise<boolean>;
  /** A null reason records a first result; a reason corrects the recorded one. */
  onResult: (scores: Scores, reason: string | null) => Promise<boolean>;
  /** The Referee Board client; the Board shows for a running fixture whose two sides are decided. */
  referee?: RefereeBoardApi | undefined;
  /** Lineup commands for the Team managers of this fixture's sides; shown only where the server grants it. */
  lineup?: LineupFreezeApi | undefined;
}) {
  const [tool, setTool] = useState<Tool>(null);
  const account = useIdentityScope();
  const { language } = useHoomaTranslation();
  const isArabic = language === "ar";
  const location = useLocation();
  const navigate = useNavigate();
  function openTeam(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    const destination = event.currentTarget.getAttribute("href");
    if (!destination) return;
    navigate(destination, {
      state: {
        returnTo: location.pathname + location.search + location.hash,
        returnState: { ...readReturnState(location.state), scrollY: window.scrollY },
        fixtureReturn: readFixtureReturn(location.state),
      },
    });
  }
  const side = (entryId: string | null): Side => {
    const entry = entryId ? entries.get(entryId) : undefined;
    if (!entry) return null;
    // A Team that is no longer public keeps its place; show a neutral side, never an invented identity.
    return entry.team
      ? { id: entry.team.id, name: entry.team.name, badgeUrl: entry.team.badgeUrl }
      : { id: entry.id, name: "Unavailable team", badgeUrl: null };
  };
  const home = side(match.homeEntryId);
  const away = side(match.awayEntryId);
  const played = match.homeScore !== null && match.awayScore !== null;
  const bye = Boolean(match.completedAt) && !played;
  const ready = Boolean(home && away);
  const running = tournament.status === "IN_PROGRESS";
  const canManage = tournament.isOrganizer && running && !match.completedAt;
  const canCorrect =
    tournament.isOrganizer && (running || tournament.status === "COMPLETED") && played;
  // Saved data is the key: if the server's copy changes, an open editor restarts from it.
  const saved = [
    match.scheduledAt,
    match.venueLabel,
    JSON.stringify(match.venue),
    match.completedAt,
    match.resultRevisions,
  ].join("|");

  const venueCopy = useTournamentVenueCopy();
  const status = matchStatus(match, matchKind(match));
  const pens =
    match.homePenalties !== null && match.awayPenalties !== null
      ? `Penalties ${match.homePenalties}-${match.awayPenalties}`
      : null;
  const message =
    match.resultRevisions > 1
      ? [pens, `Corrected ${match.resultRevisions - 1}×`].filter(Boolean).join(" · ")
      : pens;
  const toggle = (next: Exclude<Tool, null>) => setTool((now) => (now === next ? null : next));
  const closeWhen = (done: Promise<boolean>) =>
    done.then((ok) => {
      if (ok) setTool(null);
      return ok;
    });

  const statSides = { homeName: home?.name ?? "Home", awayName: away?.name ?? "Away" };
  const renderFixture = (board: ReactNode, presentation?: FixturePresentation) => (
    <TournamentTeamTotals
      load={presentation?.started || match.completedAt ? (loadTeamFacts ?? null) : null}
      refreshKey={`${match.id}:${presentation?.revision ?? ""}:${match.completedAt ?? ""}:${match.resultRevisions}`}
    >
      <div hidden={presentation?.focused}>
        <TeamMatchCard
          scoreboardSupplement={<TournamentBroadcastStats {...statSides} />}
          minimumLabel={presentation?.minimumLabel}
          eyebrow={`${fixtureRoundLabel(match.round, totalRounds, tournament.competition)} · ${match.position}`}
          statusLabel={
            played
              ? status.label
              : presentation?.live
                ? "Live"
                : (presentation?.phaseLabel ?? status.label)
          }
          statusTone={
            !played && presentation?.live ? "accent" : presentation?.paused ? "gold" : status.tone
          }
          phaseLabel={
            played && match.resultSource !== "OFFICIAL" ? undefined : presentation?.phaseLabel
          }
          clockLabel={
            played && match.resultSource !== "OFFICIAL" ? undefined : presentation?.clockLabel
          }
          scoreVisible={played || Boolean(presentation)}
          paused={presentation?.paused}
          home={home}
          away={away}
          homeHref={
            home && match.homeEntryId && entries.get(match.homeEntryId)?.team
              ? `/teams/${encodeURIComponent(home.id)}`
              : undefined
          }
          awayHref={
            away && match.awayEntryId && entries.get(match.awayEntryId)?.team
              ? `/teams/${encodeURIComponent(away.id)}`
              : undefined
          }
          onTeamClick={openTeam}
          openLabel={bye ? "Bye" : "To be decided"}
          centerLabel={
            played
              ? `${match.homeScore}-${match.awayScore}`
              : presentation
                ? `${presentation.score.home}:${presentation.score.away}`
                : bye
                  ? "—"
                  : "VS"
          }
          dateLabel={
            bye
              ? "Advances to the next round"
              : match.scheduledAt
                ? formatKickoff(match.scheduledAt)
                : "Kick-off not set"
          }
          venue={
            match.venue?.kind === "PITCH"
              ? `${match.venueLabel} · ${venueCopy.notBooked}`
              : match.venue?.kind === "COMMUNITY"
                ? `${venueCopy.community} · ${match.venueLabel}`
                : match.venueLabel
          }
          message={message}
        >
          {canManage ? (
            <>
              <button
                type="button"
                aria-expanded={tool === "fixture"}
                onClick={() => toggle("fixture")}
              >
                Fixture
              </button>
              <button
                type="button"
                aria-expanded={tool === "result"}
                disabled={!ready}
                onClick={() => toggle("result")}
              >
                Result
              </button>
            </>
          ) : null}
          {match.resultRevisions > 1 ? (
            <button
              type="button"
              aria-expanded={tool === "history"}
              onClick={() => toggle("history")}
            >
              Result history
            </button>
          ) : null}
          {canCorrect ? (
            <button
              type="button"
              aria-expanded={tool === "result"}
              onClick={() => toggle("result")}
            >
              Correct result
            </button>
          ) : null}
          {tool === "fixture" && canManage ? (
            <ScheduleForm
              key={saved}
              match={match}
              busy={busy}
              error={error}
              onSave={(when, venue) => closeWhen(onSchedule(when, venue))}
            />
          ) : null}
          {tool === "result" && (canCorrect || (canManage && ready)) ? (
            <ResultForm
              key={saved}
              match={match}
              home={home}
              away={away}
              league={tournament.competition === "LEAGUE"}
              correcting={canCorrect}
              busy={busy}
              error={error}
              onSave={(scores, reason) => closeWhen(onResult(scores, reason))}
            />
          ) : null}
          {tool === "history" && match.resultRevisions > 1 ? (
            <ResultHistory revisions={match.resultRevisions} load={loadHistory} />
          ) : null}
          {lineup && tournament.status === "IN_PROGRESS" && !match.completedAt
            ? [match.homeEntryId, match.awayEntryId].map((entryId) => {
                const entry = entryId ? entries.get(entryId) : undefined;
                if (!entryId || !entry?.canManageLineup || !entry.team) return null;
                return (
                  <TournamentLineupFreeze
                    key={`${account ?? "none"}:${entryId}`}
                    api={lineup}
                    tournamentId={tournament.id}
                    matchId={match.id}
                    entryId={entryId}
                    teamId={entry.team.id}
                    teamName={entry.team.name}
                  />
                );
              })
            : null}
        </TeamMatchCard>
      </div>
      {played ? (
        <p className="tournaments-match-provenance" dir={isArabic ? "rtl" : "ltr"}>
          {resultSourceLabel(match.resultSource, isArabic)}
        </p>
      ) : null}
      {board}
      <TournamentTeamTotalsDetails
        {...statSides}
        completed={Boolean(match.completedAt)}
        showEvents={!presentation?.viewerRole || presentation.viewerRole === "VIEWER"}
      />
    </TournamentTeamTotals>
  );
  return referee && (running || tournament.status === "COMPLETED") && ready && !bye ? (
    <RefereeBoardPanel
      api={referee}
      tournamentId={tournament.id}
      matchId={match.id}
      renderFixture={renderFixture}
      initialDirectoryUsername={readHireCandidate(location.search)}
      consoleScoreboardSupplement={<TournamentBroadcastStats {...statSides} />}
      viewerEventsInFixture={Boolean(loadTeamFacts)}
    />
  ) : (
    renderFixture(null)
  );
}
