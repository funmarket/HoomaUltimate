import { TEAM_POSITION_ROLES } from "@hooma/contracts";
import type { TeamGameFormationInput, TeamGameSide } from "@hooma/contracts/team-games";
import { useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import {
  formationFitsFormat,
  type FootballFormat,
  type PositionRole,
} from "./team-formation-presets";
import { createTeamGameApi, type TeamGameParticipantView } from "./team-game-api";
import { participantName, type TeamGameDraft } from "./team-game-lineup";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

/** Roles and bench of one side. Shape and players are chosen on the pitch above. */
export function TeamGameFormationEditor({
  gameId,
  side,
  format,
  participants,
  draft,
  onDraft,
  onSaved,
}: {
  readonly gameId: string;
  readonly side: TeamGameSide;
  readonly format: FootballFormat;
  readonly participants: readonly TeamGameParticipantView[];
  readonly draft: TeamGameDraft;
  readonly onDraft: (change: (current: TeamGameDraft) => TeamGameDraft) => void;
  readonly onSaved: () => void;
}) {
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const starters = draft.slots.flatMap((slot) => (slot.participantId ? [slot.participantId] : []));
  const complete = starters.length === draft.slots.length;
  const validShape = formationFitsFormat(draft.formation, format);
  const spare = participants.filter((participant) => !starters.includes(participant.id));

  const nameOf = (participantId: string | null) => {
    const player = participants.find(({ id }) => id === participantId);
    return player ? participantName(player, t("hoomaPlayer")) : t("gameChoosePlayer");
  };
  const changeRole = (index: number, position: PositionRole) =>
    onDraft((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, position } : slot,
      ),
    }));

  async function save(published: boolean) {
    setBusy(true);
    setError("");
    setNotice("");
    const input: TeamGameFormationInput = {
      name: draft.name.trim() || `${side === "HOME" ? "Home" : "Away"} match plan`,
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
      setNotice(t(published ? "gameFormationPublished" : "gameDraftSaved"));
      onSaved();
    } catch (reason) {
      setError(failure(reason, "gameActionFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="team-game__panel" aria-label={t("gameLineup")}>
      <h4>{t("gameLineup")}</h4>
      <ol className="team-game__starters">
        {draft.slots.map((slot, index) => (
          <li key={index}>
            <bdi data-open={slot.participantId ? undefined : true}>
              {nameOf(slot.participantId)}
            </bdi>
            <select
              className="team-game__field"
              aria-label={t("gameStarterRole", { number: index + 1 })}
              value={slot.position}
              onChange={(event) => changeRole(index, event.target.value as PositionRole)}
            >
              {TEAM_POSITION_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ol>
      <fieldset className="team-game__bench">
        <legend>{t("gameBench")}</legend>
        {spare.length ? (
          <div className="team-game__chips">
            {spare.map((participant) => (
              <label key={participant.id} className="team-game__chip">
                <input
                  type="checkbox"
                  checked={draft.bench.includes(participant.id)}
                  onChange={(event) => {
                    const { checked } = event.target;
                    onDraft((current) => ({
                      ...current,
                      bench: checked
                        ? [...current.bench, participant.id]
                        : current.bench.filter((id) => id !== participant.id),
                    }));
                  }}
                />
                {participantName(participant, t("hoomaPlayer"))}
              </label>
            ))}
          </div>
        ) : (
          <p>{t("gameBenchEmpty")}</p>
        )}
      </fieldset>
      {complete ? null : <p>{t("gamePublishHint")}</p>}
      <div className="team-game__pair">
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          disabled={busy || !validShape}
          onClick={() => void save(false)}
        >
          {t("gameSaveDraft")}
        </button>
        <button
          type="button"
          className="hooma-solid-action"
          disabled={busy || !validShape || !complete}
          onClick={() => void save(true)}
        >
          {t("gamePublish")}
        </button>
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="team-game__notice" role="status">
          {notice}
        </p>
      ) : null}
    </section>
  );
}
