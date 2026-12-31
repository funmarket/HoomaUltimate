import { useCallback, useEffect, useMemo, useState } from "react";
import type { TeamGameCardTeam } from "../api";
import { useHoomaFrontend } from "../context";
import type { FootballFormat } from "./team-formation-presets";
import { createTeamGameApi, type TeamGameTactics } from "./team-game-api";
import { TeamGameCancelControl } from "./TeamGameCancelControl";
import { TeamGameCheckInCard } from "./TeamGameCheckInCard";
import type { TeamGameSummary } from "../api";
import { TeamGameSchedulePanel } from "./TeamGameSchedulePanel";
import { TeamGameSideBoard } from "./TeamGameSideBoard";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

/** Both sides' game-scoped formations. The opponent side and closed games are read-only. */
export function TeamGameTacticsPanel({
  gameId,
  scheduledAt = null,
  teams,
  onGameChanged,
  savedVenue,
}: {
  readonly gameId: string;
  readonly savedVenue?: TeamGameSummary | undefined;
  readonly scheduledAt?: string | null;
  readonly teams?: { readonly HOME: TeamGameCardTeam; readonly AWAY: TeamGameCardTeam };
  /** The match itself changed (kickoff agreed, cancelled), so its header is out of date. */
  readonly onGameChanged?: () => void;
}) {
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [tactics, setTactics] = useState<TeamGameTactics | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(() => api.tactics(gameId), [api, gameId]);
  const reload = () => setAttempt((value) => value + 1);
  const gameChanged = () => {
    reload();
    onGameChanged?.();
  };

  useEffect(() => {
    let active = true;
    setError("");
    void load()
      .then((value) => {
        if (active) setTactics(value);
      })
      .catch((reason: unknown) => {
        if (active) setError(failure(reason, "gameLoadFailed"));
      });
    return () => {
      active = false;
    };
  }, [load, failure, attempt]);

  if (error)
    return (
      <div className="error-box" role="alert">
        <p>{error}</p>
        <button type="button" className="hooma-outline-control hooma-action" onClick={reload}>
          {t("gameTacticsReload")}
        </button>
      </div>
    );
  if (!tactics) return <p className="team-game__note">{t("gameTacticsLoading")}</p>;

  const closed =
    tactics.game.status === "COMPLETED" ||
    tactics.game.status === "CANCELLED" ||
    tactics.game.status === "ABANDONED";
  return (
    <section className="team-game__stack" aria-label={t("gameLineup")}>
      <div className="team-game__sides">
        {(["HOME", "AWAY"] as const).map((side) => (
          <TeamGameSideBoard
            key={side}
            gameId={gameId}
            side={side}
            format={tactics.game.format as FootballFormat}
            data={tactics.sides[side]}
            teamId={side === "HOME" ? tactics.game.homeTeamId : tactics.game.awayTeamId}
            team={teams?.[side]}
            editable={tactics.editable[side] && !closed}
            onSaved={reload}
            onGameChanged={gameChanged}
          />
        ))}
      </div>
      <TeamGameCheckInCard gameId={gameId} confirmed={tactics.game.status === "CONFIRMED"} />
      <TeamGameSchedulePanel
        gameId={gameId}
        tactics={tactics}
        onConfirmed={gameChanged}
        savedVenue={savedVenue}
      />
      {!closed &&
      (tactics.editable.HOME || tactics.editable.AWAY) &&
      (!scheduledAt || new Date(scheduledAt).getTime() > Date.now()) ? (
        <TeamGameCancelControl gameId={gameId} onCancelled={gameChanged} />
      ) : null}
    </section>
  );
}
