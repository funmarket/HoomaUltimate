import type { TeamGameSide } from "@hooma/contracts/team-games";
import { TeamBadge } from "@hooma/ui/team";
import { useEffect, useMemo, useState } from "react";
import type { TeamGameCardTeam } from "../api";
import type { FootballFormat } from "./team-formation-presets";
import type { TeamGameSideView } from "./team-game-api";
import {
  asLineup,
  asRoster,
  draftFrom,
  participantName,
  type TeamGameDraft,
} from "./team-game-lineup";
import { TeamGameFormationEditor } from "./TeamGameFormationEditor";
import { TeamGameSquadControls } from "./TeamGameSquadControls";
import { TeamLineupPitch } from "./TeamLineupPitch";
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
}: {
  readonly gameId: string;
  readonly side: TeamGameSide;
  readonly format: FootballFormat;
  readonly data: TeamGameSideView;
  readonly teamId: string;
  readonly team?: TeamGameCardTeam | undefined;
  readonly editable: boolean;
  readonly onSaved: () => void;
}) {
  const t = useTeamsText();
  const label = t(side === "HOME" ? "homeSide" : "awaySide");
  const planName = `${side === "HOME" ? "Home" : "Away"} match plan`;
  const roster = useMemo(() => asRoster(data.participants), [data.participants]);
  const [draft, setDraft] = useState<TeamGameDraft>(() => draftFrom(data, format, planName));
  useEffect(() => setDraft(draftFrom(data, format, planName)), [data, format, planName]);

  const formation = data.formation;
  const benched = (formation?.bench ?? []).flatMap(
    (entry) => data.participants.find(({ id }) => id === entry.participantId) ?? [],
  );
  return (
    <article className="team-game__side" data-side={side}>
      <header className="team-game__side-head">
        {team ? (
          <TeamBadge name={team.name} src={team.badgeUrl} className="team-game__crest" />
        ) : null}
        <div>
          <h3 dir="auto">{team?.name ?? label}</h3>
          <small>
            {team ? label : null}
            {team && !editable ? " · " : null}
            {editable ? null : t("gameViewOnly")}
          </small>
        </div>
      </header>
      <TeamLineupPitch
        teamName={label}
        lineup={
          editable
            ? asLineup(draft, formation?.published ?? false, format)
            : formation
              ? asLineup(formation, formation.published, format)
              : null
        }
        roster={roster}
        t={t}
      />
      {benched.length ? (
        <p className="team-game__note">
          {t("gameBench")}:{" "}
          <bdi>{benched.map((player) => participantName(player, t("hoomaPlayer"))).join(", ")}</bdi>
        </p>
      ) : null}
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
