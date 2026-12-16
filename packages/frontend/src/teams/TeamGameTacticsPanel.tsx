import { useCallback, useEffect, useMemo, useState } from "react";
import { TEAM_POSITION_ROLES } from "@hooma/contracts";
import type { TeamGameFormationInput, TeamGameSide } from "@hooma/contracts/team-games";
import type { TeamLineupView, TeamRosterPlayer } from "../api";
import { useHoomaFrontend } from "../context";
import {
  FORMATIONS,
  defaultFormation,
  formationFitsFormat,
  presetSlots,
  type FootballFormat,
  type PositionRole,
} from "./team-formation-presets";
import {
  createTeamGameApi,
  type TeamGameParticipantView,
  type TeamGameSideView,
  type TeamGameTactics,
} from "./team-game-api";
import { TeamLineupPitch } from "./TeamLineupPitch";
import { TeamGameCancelControl } from "./TeamGameCancelControl";
import { TeamGameCheckInCard } from "./TeamGameCheckInCard";
import { TeamGameSchedulePanel } from "./TeamGameSchedulePanel";
import { TeamGameSquadControls } from "./TeamGameSquadControls";

type Draft = {
  name: string;
  formation: string;
  slots: Array<{
    participantId: string | null;
    position: PositionRole;
    x: number;
    y: number;
    sortOrder: number;
  }>;
  bench: string[];
};

function participantLabel(participant: TeamGameParticipantView): string {
  return (
    participant.user.presentation?.displayName ??
    participant.user.presentation?.username ??
    participant.user.id
  );
}

/** The pitch component reads roster-shaped players; participants map onto it without a second pitch. */
function asRoster(participants: readonly TeamGameParticipantView[]): TeamRosterPlayer[] {
  return participants.map((participant) => ({
    id: participant.id,
    userId: participant.user.id,
    joinedAt: "",
    user: { presentation: participant.user.presentation },
  }));
}

function asLineup(
  formation: NonNullable<TeamGameSideView["formation"]> | Draft,
  published: boolean,
  format: string,
): TeamLineupView {
  return {
    id: "game-formation",
    name: formation.name,
    formation: formation.formation,
    matchFormat: format,
    published,
    isCurrent: true,
    slots: formation.slots.map((slot, index) => ({
      teamPlayerId: slot.participantId,
      position: slot.position,
      x: slot.x,
      y: slot.y,
      isStarter: true,
      sortOrder: index,
    })),
  };
}

function draftFrom(side: TeamGameSideView, format: FootballFormat, teamLabel: string): Draft {
  if (side.formation)
    return {
      name: side.formation.name,
      formation: side.formation.formation,
      slots: side.formation.slots.map((slot, index) => ({
        participantId: slot.participantId,
        position: slot.position as PositionRole,
        x: slot.x,
        y: slot.y,
        sortOrder: index,
      })),
      bench: side.formation.bench.map((entry) => entry.participantId),
    };
  const formation = defaultFormation(format);
  return {
    name: `${teamLabel} match plan`,
    formation,
    slots: presetSlots(formation, format).map((slot) => ({ ...slot, participantId: null })),
    bench: [],
  };
}

/** Both sides' game-scoped formations. The opponent side and closed games are read-only. */
export function TeamGameTacticsPanel({
  gameId,
  scheduledAt = null,
}: {
  readonly gameId: string;
  readonly scheduledAt?: string | null;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [tactics, setTactics] = useState<TeamGameTactics | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(() => api.tactics(gameId), [api, gameId]);

  useEffect(() => {
    let active = true;
    setError("");
    void load()
      .then((value) => {
        if (active) setTactics(value);
      })
      .catch((reason: unknown) => {
        if (active) setError(protectedError(reason, "Unable to load match tactics"));
      });
    return () => {
      active = false;
    };
  }, [load, protectedError, attempt]);

  if (error)
    return (
      <div className="error-box" role="alert">
        <p>{error}</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          Reload tactics
        </button>
      </div>
    );
  if (!tactics) return <p className="status">Loading tactics…</p>;

  const closed =
    tactics.game.status === "COMPLETED" ||
    tactics.game.status === "CANCELLED" ||
    tactics.game.status === "ABANDONED";
  return (
    <section className="team-game-tactics" aria-label="Match tactics">
      {(["HOME", "AWAY"] as const).map((side) => (
        <SideBoard
          key={side}
          gameId={gameId}
          side={side}
          format={tactics.game.format as FootballFormat}
          data={tactics.sides[side]}
          teamId={side === "HOME" ? tactics.game.homeTeamId : tactics.game.awayTeamId}
          editable={tactics.editable[side] && !closed}
          onSaved={() => setAttempt((value) => value + 1)}
        />
      ))}
      <TeamGameCheckInCard gameId={gameId} confirmed={tactics.game.status === "CONFIRMED"} />
      <TeamGameSchedulePanel
        gameId={gameId}
        tactics={tactics}
        onConfirmed={() => setAttempt((value) => value + 1)}
      />
      {!closed &&
      (tactics.editable.HOME || tactics.editable.AWAY) &&
      (!scheduledAt || new Date(scheduledAt).getTime() > Date.now()) ? (
        <TeamGameCancelControl
          gameId={gameId}
          onCancelled={() => setAttempt((value) => value + 1)}
        />
      ) : null}
    </section>
  );
}

function SideBoard({
  gameId,
  side,
  format,
  data,
  teamId,
  editable,
  onSaved,
}: {
  gameId: string;
  side: TeamGameSide;
  format: FootballFormat;
  data: TeamGameSideView;
  teamId: string;
  editable: boolean;
  onSaved: () => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const label = side === "HOME" ? "Home" : "Away";
  const roster = useMemo(() => asRoster(data.participants), [data.participants]);
  const byId = useMemo(
    () => new Map(data.participants.map((participant) => [participant.id, participant])),
    [data.participants],
  );
  const [draft, setDraft] = useState<Draft>(() => draftFrom(data, format, label));
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(draftFrom(data, format, label)), [data, format, label]);

  const starters = draft.slots.flatMap((slot) => (slot.participantId ? [slot.participantId] : []));
  const used = new Set([...starters, ...draft.bench]);
  const complete = starters.length === draft.slots.length;
  const validShape = formationFitsFormat(draft.formation, format);

  async function save(published: boolean) {
    setBusy(true);
    setError("");
    setNotice("");
    const input: TeamGameFormationInput = {
      name: draft.name.trim() || `${label} match plan`,
      formation: draft.formation,
      matchFormat: format,
      published,
      slots: draft.slots.map((slot, index) => ({
        participantId: slot.participantId,
        position: slot.position,
        x: slot.x,
        y: slot.y,
        isStarter: true,
        sortOrder: index,
      })),
      bench: draft.bench,
    };
    try {
      await api.saveFormation(gameId, side, input);
      setNotice(published ? "Formation published." : "Draft saved.");
      onSaved();
    } catch (reason) {
      setError(protectedError(reason, "Unable to save the formation"));
    } finally {
      setBusy(false);
    }
  }

  const preview = asLineup(draft, data.formation?.published ?? false, format);
  return (
    <article className="panel team-game-side" data-side={side}>
      <h3>
        {label} side {editable ? "" : "· view only"}
      </h3>
      {editable ? (
        <TeamGameSquadControls
          gameId={gameId}
          side={side}
          teamId={teamId}
          participants={data.participants}
          onChanged={onSaved}
        />
      ) : null}
      <TeamLineupPitch
        teamName={`${label} side`}
        lineup={
          editable
            ? preview
            : data.formation
              ? asLineup(data.formation, data.formation.published, format)
              : null
        }
        roster={roster}
      />
      {data.formation && data.formation.bench.length ? (
        <p className="muted">
          Bench:{" "}
          {data.formation.bench
            .map((entry) => byId.get(entry.participantId))
            .filter((participant): participant is TeamGameParticipantView => Boolean(participant))
            .map(participantLabel)
            .join(", ")}
        </p>
      ) : null}
      {editable ? (
        <div className="team-game-editor">
          <label>
            Formation
            <select
              value={FORMATIONS[format].includes(draft.formation) ? draft.formation : "CUSTOM"}
              onChange={(event) => {
                const next = event.target.value;
                const formation = next === "CUSTOM" ? defaultFormation(format) : next;
                setDraft((current) => ({
                  ...current,
                  formation,
                  slots: presetSlots(next === "CUSTOM" ? "CUSTOM" : next, format).map(
                    (slot, index) => ({
                      ...slot,
                      participantId: current.slots[index]?.participantId ?? null,
                    }),
                  ),
                }));
              }}
            >
              {FORMATIONS[format].map((item) => (
                <option key={item} value={item}>
                  {item === "CUSTOM" ? "Custom shape…" : item}
                </option>
              ))}
            </select>
          </label>
          {draft.slots.map((slot, index) => (
            <div className="slot-row" key={index}>
              <label>
                Starter {index + 1}
                <select
                  value={slot.participantId ?? ""}
                  onChange={(event) => {
                    const participantId = event.target.value || null;
                    setDraft((current) => ({
                      ...current,
                      slots: current.slots.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, participantId } : item,
                      ),
                    }));
                  }}
                >
                  <option value="">Choose player</option>
                  {data.participants.map((participant) => (
                    <option
                      key={participant.id}
                      value={participant.id}
                      disabled={used.has(participant.id) && slot.participantId !== participant.id}
                    >
                      {participantLabel(participant)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Role
                <select
                  value={slot.position}
                  onChange={(event) => {
                    const position = event.target.value as PositionRole;
                    setDraft((current) => ({
                      ...current,
                      slots: current.slots.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, position } : item,
                      ),
                    }));
                  }}
                >
                  {TEAM_POSITION_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ))}
          <fieldset>
            <legend>Bench</legend>
            {data.participants
              .filter((participant) => !starters.includes(participant.id))
              .map((participant) => (
                <label key={participant.id} className="check">
                  <input
                    type="checkbox"
                    checked={draft.bench.includes(participant.id)}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        bench: event.target.checked
                          ? [...current.bench, participant.id]
                          : current.bench.filter((id) => id !== participant.id),
                      }))
                    }
                  />
                  {participantLabel(participant)}
                </label>
              ))}
          </fieldset>
          <div className="slot-actions">
            <button type="button" disabled={busy || !validShape} onClick={() => void save(false)}>
              Save draft
            </button>
            <button
              type="button"
              disabled={busy || !validShape || !complete}
              onClick={() => void save(true)}
            >
              Publish formation
            </button>
          </div>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          {notice ? <p className="status">{notice}</p> : null}
        </div>
      ) : null}
    </article>
  );
}
