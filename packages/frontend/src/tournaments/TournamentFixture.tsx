import { useState, type FormEvent } from "react";
import { TeamMatchCard } from "@hooma/ui";
import type {
  TournamentDetail,
  TournamentMatch,
  TournamentResultRevision,
} from "@hooma/contracts/tournaments";
import { formatPitchCalendarTime, pitchCalendarClockInput } from "../pitch/pitch-calendar-time";
import { roundLabel } from "./tournament-format";

type Tool = "fixture" | "result" | "history" | null;

export interface FixtureHandlers {
  readonly busy: boolean;
  readonly loadHistory: (match: TournamentMatch) => Promise<TournamentResultRevision[]>;
  readonly onSchedule: (match: TournamentMatch, localTime: string, venue: string) => void;
  readonly onResult: (
    match: TournamentMatch,
    scores: [number, number, number | null, number | null],
    /** Null records a first result; a reason corrects the recorded one. */
    reason: string | null,
  ) => void;
}

function ScoreField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="tournaments-field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={99}
        value={value}
        required
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/** One fixture in the Teams match-card presentation; scheduling and results stay secondary tools. */
export function TournamentFixture({
  match,
  tournament,
  totalRounds,
  entries,
  handlers,
}: {
  match: TournamentMatch;
  tournament: TournamentDetail;
  totalRounds: number;
  entries: ReadonlyMap<string, TournamentDetail["entries"][number]>;
  handlers: FixtureHandlers;
}) {
  const [tool, setTool] = useState<Tool>(null);
  const savedWhen = match.scheduledAt
    ? `${new Date(match.scheduledAt).toLocaleDateString("en-CA", { timeZone: tournament.timezone })}T${pitchCalendarClockInput(match.scheduledAt, tournament.timezone)}`
    : "";
  const [when, setWhen] = useState(savedWhen);
  const [venue, setVenue] = useState(match.venueLabel ?? "");
  const [home, setHome] = useState(String(match.homeScore ?? 0));
  const [away, setAway] = useState(String(match.awayScore ?? 0));
  const [homePens, setHomePens] = useState(String(match.homePenalties ?? ""));
  const [awayPens, setAwayPens] = useState(String(match.awayPenalties ?? ""));
  const [reason, setReason] = useState("");
  const [history, setHistory] = useState<TournamentResultRevision[] | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);

  const side = (entryId: string | null) => {
    const entry = entryId ? entries.get(entryId) : undefined;
    if (!entryId || !entry) return null;
    // A Team that is no longer public keeps its place; show a neutral side, never an invented identity.
    return entry.team
      ? { id: entry.team.id, name: entry.team.name, badgeUrl: entry.team.badgeUrl }
      : { id: entry.id, name: "Unavailable team", badgeUrl: null };
  };
  const homeSide = side(match.homeEntryId);
  const awaySide = side(match.awayEntryId);
  const played = match.homeScore !== null && match.awayScore !== null;
  const bye = Boolean(match.completedAt) && !played;
  const ready = Boolean(homeSide && awaySide);
  const canManage =
    tournament.isOrganizer && tournament.status === "IN_PROGRESS" && !match.completedAt;
  const canCorrect =
    tournament.isOrganizer &&
    (tournament.status === "IN_PROGRESS" || tournament.status === "COMPLETED") &&
    played;
  const level = home === away;
  const penaltiesValid = !level || (homePens !== "" && awayPens !== "" && homePens !== awayPens);
  const resultChanged =
    home !== String(match.homeScore) ||
    away !== String(match.awayScore) ||
    (level ? homePens : "") !== String(match.homePenalties ?? "") ||
    (level ? awayPens : "") !== String(match.awayPenalties ?? "");
  const scheduleChanged =
    (when !== "" && when !== savedWhen) ||
    (venue.trim() !== "" && venue.trim() !== (match.venueLabel ?? ""));

  const status = bye
    ? { label: "Bye", tone: "neutral" as const }
    : played
      ? { label: "Full time", tone: "accent" as const }
      : ready
        ? match.scheduledAt
          ? { label: "Scheduled", tone: "gold" as const }
          : { label: "To schedule", tone: "gold" as const }
        : { label: "Awaiting teams", tone: "neutral" as const };
  const pens =
    match.homePenalties !== null && match.awayPenalties !== null
      ? `Penalties ${match.homePenalties}-${match.awayPenalties}`
      : null;
  const message =
    match.resultRevisions > 1
      ? [pens, `Corrected ${match.resultRevisions - 1}×`].filter(Boolean).join(" · ")
      : pens;

  function toggleHistory() {
    if (tool === "history") return setTool(null);
    setTool("history");
    setHistoryFailed(false);
    handlers.loadHistory(match).then(setHistory, () => setHistoryFailed(true));
  }

  function submitResult(event: FormEvent) {
    event.preventDefault();
    handlers.onResult(
      match,
      [
        Number(home),
        Number(away),
        level ? Number(homePens) : null,
        level ? Number(awayPens) : null,
      ],
      canCorrect ? reason.trim() : null,
    );
  }

  return (
    <TeamMatchCard
      eyebrow={`${roundLabel(match.round, totalRounds)} · ${match.position}`}
      statusLabel={status.label}
      statusTone={status.tone}
      home={homeSide}
      away={awaySide}
      openLabel={bye ? "Bye" : "To be decided"}
      centerLabel={played ? `${match.homeScore}-${match.awayScore}` : bye ? "—" : "VS"}
      dateLabel={
        bye
          ? "Advances to the next round"
          : match.scheduledAt
            ? formatPitchCalendarTime(match.scheduledAt, tournament.timezone)
            : "Kick-off not set"
      }
      venue={match.venueLabel}
      message={message}
    >
      {canManage ? (
        <>
          <button
            type="button"
            aria-expanded={tool === "fixture"}
            onClick={() => setTool(tool === "fixture" ? null : "fixture")}
          >
            Fixture
          </button>
          <button
            type="button"
            aria-expanded={tool === "result"}
            disabled={!ready}
            onClick={() => setTool(tool === "result" ? null : "result")}
          >
            Result
          </button>
          {tool === "fixture" ? (
            <form
              className="tournaments-tool"
              onSubmit={(event) => {
                event.preventDefault();
                handlers.onSchedule(match, when, venue);
              }}
            >
              <label className="tournaments-field">
                <span>Kick-off ({tournament.timezone})</span>
                <input
                  type="datetime-local"
                  value={when}
                  onChange={(event) => setWhen(event.target.value)}
                />
              </label>
              <label className="tournaments-field">
                <span>Venue</span>
                <input
                  value={venue}
                  maxLength={120}
                  onChange={(event) => setVenue(event.target.value)}
                />
              </label>
              <button
                className="primary"
                type="submit"
                disabled={handlers.busy || !scheduleChanged}
              >
                Save fixture
              </button>
            </form>
          ) : null}
          {tool === "result" && ready ? (
            <form className="tournaments-tool" onSubmit={submitResult}>
              <div className="tournaments-scores">
                <ScoreField label={homeSide?.name ?? ""} value={home} onChange={setHome} />
                <ScoreField label={awaySide?.name ?? ""} value={away} onChange={setAway} />
              </div>
              {level ? (
                <div className="tournaments-scores">
                  <ScoreField label="Penalties" value={homePens} onChange={setHomePens} />
                  <ScoreField label="Penalties" value={awayPens} onChange={setAwayPens} />
                </div>
              ) : null}
              <button className="primary" type="submit" disabled={handlers.busy || !penaltiesValid}>
                Record result
              </button>
            </form>
          ) : null}
        </>
      ) : null}
      {match.resultRevisions > 1 ? (
        <>
          <button type="button" aria-expanded={tool === "history"} onClick={toggleHistory}>
            Result history
          </button>
          {tool === "history" ? (
            <ol className="tournaments-history" aria-label="Result history">
              {historyFailed ? <li>Could not load the history.</li> : null}
              {!historyFailed && !history ? <li>Loading…</li> : null}
              {(history ?? []).map((revision) => (
                <li key={revision.revision}>
                  <strong>
                    {revision.homeScore}-{revision.awayScore}
                    {revision.homePenalties !== null && revision.awayPenalties !== null
                      ? ` (pens ${revision.homePenalties}-${revision.awayPenalties})`
                      : ""}
                  </strong>
                  <span>
                    {revision.revision === 1 ? "Original result" : revision.reason} ·{" "}
                    {formatPitchCalendarTime(revision.recordedAt, tournament.timezone)}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
        </>
      ) : null}
      {canCorrect ? (
        <>
          <button
            type="button"
            aria-expanded={tool === "result"}
            onClick={() => setTool(tool === "result" ? null : "result")}
          >
            Correct result
          </button>
          {tool === "result" ? (
            <form className="tournaments-tool" onSubmit={submitResult}>
              <div className="tournaments-scores">
                <ScoreField label={homeSide?.name ?? ""} value={home} onChange={setHome} />
                <ScoreField label={awaySide?.name ?? ""} value={away} onChange={setAway} />
              </div>
              {level ? (
                <div className="tournaments-scores">
                  <ScoreField label="Penalties" value={homePens} onChange={setHomePens} />
                  <ScoreField label="Penalties" value={awayPens} onChange={setAwayPens} />
                </div>
              ) : null}
              <label className="tournaments-field">
                <span>Reason for the correction</span>
                <input
                  value={reason}
                  maxLength={300}
                  required
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <button
                className="primary"
                type="submit"
                disabled={
                  handlers.busy || !penaltiesValid || !resultChanged || reason.trim().length < 3
                }
              >
                Save correction
              </button>
            </form>
          ) : null}
        </>
      ) : null}
    </TeamMatchCard>
  );
}
