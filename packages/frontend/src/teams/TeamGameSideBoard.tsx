import type { TeamGameSide } from "@hooma/contracts/team-games";
import { TeamBadge } from "@hooma/ui/team";
import { useState } from "react";
import type { TeamGameCardTeam } from "../api";
import { FormationBench } from "../formation/FormationBench";
import { FormationPitch } from "../formation/FormationPitch";
import type { FootballFormat } from "./team-formation-presets";
import type { TeamGameSideView } from "./team-game-api";
import {
  draftFrom,
  fitDraft,
  participantName,
  withStarter,
  type TeamGameDraft,
} from "./team-game-lineup";
import { TeamGameFormationEditor } from "./TeamGameFormationEditor";
import { TeamGameShapeFields } from "./TeamGameShapeFields";
import { TeamGameSquadControls } from "./TeamGameSquadControls";
import { useTeamsText } from "./use-teams-text";

/** One side of the match: its pitch, and its lineup and squad for whoever manages it. */
export function TeamGameSideBoard({
  gameId,
  side,
  format,
  data,
  teamId,
  team,
  editable,
  onSaved,
  onGameChanged,
}: {
  readonly gameId: string;
  readonly side: TeamGameSide;
  readonly format: FootballFormat;
  readonly data: TeamGameSideView;
  readonly teamId: string;
  readonly team?: TeamGameCardTeam | undefined;
  readonly editable: boolean;
  readonly onSaved: () => void;
  readonly onGameChanged: () => void;
}) {
  const t = useTeamsText();
  const label = t(side === "HOME" ? "homeSide" : "awaySide");
  const planName = `${side === "HOME" ? "Home" : "Away"} match plan`;
  // Unsaved choices survive a squad or match size change; only a newly saved lineup replaces them.
  const saved = JSON.stringify(data.formation);
  const [edit, setEdit] = useState(() => ({ saved, draft: draftFrom(data, format, planName) }));
  if (edit.saved !== saved) setEdit({ saved, draft: draftFrom(data, format, planName) });
  const squad = new Set(data.participants.map(({ id }) => id));
  const draft = fitDraft(edit.draft, format, squad);
  const setDraft = (change: (current: TeamGameDraft) => TeamGameDraft) =>
    setEdit((current) => ({
      ...current,
      draft: change(fitDraft(current.draft, format, squad)),
    }));

  const formation = data.formation;
  const shown = editable ? draft : formation;
  const slots = (shown?.slots ?? []).map((slot, index) => ({
    id: String(index),
    index,
    position: slot.position,
    x: slot.x,
    y: slot.y,
    playerId: slot.participantId,
  }));
  const players = new Map(
    data.participants.map((participant) => [
      participant.id,
      {
        id: participant.id,
        name: participantName(participant, t("hoomaPlayer")),
        photoUrl: participant.user.presentation?.photoUrl,
      },
    ]),
  );
  const bench = (
    editable ? draft.bench : (formation?.bench ?? []).map((entry) => entry.participantId)
  ).flatMap((id) => players.get(id) ?? []);
  const status = formation
    ? t(formation.published && formation.matchFormat === format ? "published" : "draft")
    : null;
  return (
    <article className="team-game__side" data-side={side}>
      <section
        className={`formation-team--game${side === "AWAY" ? " formation-team--away" : ""}`}
        aria-label={t("lineupName", { team: team?.name ?? label })}
      >
        <header className="team-game__side-head">
          {team ? (
            <TeamBadge name={team.name} src={team.badgeUrl} className="team-game__crest" />
          ) : null}
          <div>
            <h3 dir="auto">{team?.name ?? label}</h3>
            <small>
              {[team ? label : null, status, editable ? null : t("gameViewOnly")]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
          {shown ? <bdi>{shown.formation}</bdi> : null}
        </header>
        {editable ? (
          <TeamGameShapeFields
            gameId={gameId}
            format={format}
            draft={draft}
            onDraft={setDraft}
            onFormatChanged={onGameChanged}
          />
        ) : null}
        <FormationPitch
          artwork
          slots={slots}
          players={players}
          picker={
            editable
              ? {
                  tapLabel: ({ index, position }) =>
                    `${t("gameChoosePlayer")}: ${position} ${index + 1}`,
                  selectLabel: ({ index }) => t("gameStarter", { number: index + 1 }),
                  taken: new Set(slots.flatMap(({ playerId }) => playerId ?? [])),
                  onPick: ({ index }, playerId) =>
                    setDraft((current) => withStarter(current, index, playerId)),
                }
              : undefined
          }
        >
          {slots.length ? null : <p className="team-game__no-lineup">{t("lineupEmpty")}</p>}
        </FormationPitch>
        {bench.length ? (
          <FormationBench title={t("gameBench")} count={bench.length} players={bench} />
        ) : null}
      </section>
      {editable ? (
        <>
          <TeamGameFormationEditor
            gameId={gameId}
            side={side}
            format={format}
            participants={data.participants}
            draft={draft}
            onDraft={setDraft}
            onSaved={onSaved}
          />
          <TeamGameSquadControls
            gameId={gameId}
            side={side}
            teamId={teamId}
            participants={data.participants}
            onChanged={onSaved}
          />
        </>
      ) : null}
    </article>
  );
}
