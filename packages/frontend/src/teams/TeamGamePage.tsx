import { FOOTBALL_FORMATS, footballFormatLabel } from "@hooma/contracts";
import { HoomaBackIcon } from "@hooma/ui/shell";
import { TeamMatchCard } from "@hooma/ui/team";
import { useEffect, useMemo, useState } from "react";
import { HoomaApiError, type TeamGameDetail } from "../api";
import { useHoomaFrontend } from "../context";
import { FixtureBroadcastEditor } from "../arena/live/FixtureBroadcastEditor";
import { PublicTeamFixtureCard } from "./PublicTeamFixtureCard";
import { publicTeamFixture } from "./public-team-fixtures";
import type { PublicTeamFixture, TeamGameUnofficialState } from "@hooma/contracts/team-games";
import { request } from "../http";
import { useVisibleSportingRead } from "../officiating/use-visible-sporting-read";
import { PitchVenueDirections } from "../pitch/PitchVenueDirections";
import { friendlyDate } from "./team-format";
import { TeamGameLeaderChat } from "./TeamGameLeaderChat";
import { TeamGameMatchWhistlePanel } from "./TeamGameMatchWhistlePanel";
import { TeamGameTacticsPanel } from "./TeamGameTacticsPanel";
import { TeamGameUnofficialControl } from "./TeamGameUnofficialControl";
import { createTeamGameApi } from "./team-game-api";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

type GameState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly game: TeamGameDetail }
  | { readonly kind: "public"; readonly fixture: PublicTeamFixture }
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed"; readonly message: string };

const STATUS = {
  SCHEDULING: { text: "gameScheduling", tone: "gold" },
  CONFIRMED: { text: "gameConfirmed", tone: "accent" },
  COMPLETED: { text: "gameCompleted", tone: "neutral" },
  CANCELLED: { text: "challengeCancelled", tone: "neutral" },
  ABANDONED: { text: "gameAbandoned", tone: "neutral" },
} as const satisfies Record<TeamGameDetail["status"], object>;

const SPORTING_STATUS = {
  LIVE: "gameScoreLive",
  REVIEW: "gameScoreReview",
  INTERRUPTED: "gameScoreInterrupted",
  FINAL: "gameScoreFinal",
} as const;

/** Teams-owned saved match opened from Games or Coach Control; reads only, never creates a game. */
export function TeamGamePage({ gameId }: { readonly gameId: string }) {
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const { api, transport } = useHoomaFrontend();
  const [state, setState] = useState<GameState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  // An agreed kickoff or a cancellation changes the card; what is on screen stays meanwhile.
  const [changes, setChanges] = useState(0);

  useEffect(() => setState({ kind: "loading" }), [api, gameId, attempt]);
  useEffect(() => {
    let active = true;
    void api.teams
      .game(gameId)
      .then((game) => {
        if (active) setState({ kind: "ready", game });
      })
      .catch(async (reason: unknown) => {
        if (!active) return;
        if (reason instanceof HoomaApiError && [401, 403, 404].includes(reason.status)) {
          try {
            const fixture = await publicTeamFixture(transport, "game", gameId);
            if (active) setState({ kind: "public", fixture });
          } catch {
            if (active) setState({ kind: "unavailable" });
          }
          return;
        }
        const message = failure(reason, "gameLoadFailed");
        setState((current) => (current.kind === "ready" ? current : { kind: "failed", message }));
      });
    return () => {
      active = false;
    };
  }, [api, transport, gameId, failure, attempt, changes]);

  return (
    <div className="hooma-lane--content team-game">
      <a className="hooma-back-link" href="/teams">
        <HoomaBackIcon />
        {t("back")}
      </a>
      {state.kind === "loading" ? <p className="status">{t("gameLoading")}</p> : null}
      {state.kind === "unavailable" ? <p className="error">{t("gameUnavailable")}</p> : null}
      {state.kind === "failed" ? (
        <div className="error-box" role="alert">
          <p>{state.message}</p>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            onClick={() => setAttempt((value) => value + 1)}
          >
            {t("tryAgain")}
          </button>
        </div>
      ) : null}
      {state.kind === "public" ? (
        <PublicTeamFixtureCard fixture={state.fixture} link={false} player />
      ) : null}
      {state.kind === "ready" ? (
        <MatchDetails game={state.game} onChanged={() => setChanges((value) => value + 1)} />
      ) : null}
    </div>
  );
}

type MatchScore = {
  status: "LIVE" | "REVIEW" | "INTERRUPTED" | "FINAL";
  score: { home: number; away: number };
};
const needsMatchScoreRefresh = (value: MatchScore | null) =>
  value === null || value.status === "LIVE" || value.status === "REVIEW";

const watchUnofficial = (result: TeamGameUnofficialState) => result.canPropose;

function MatchDetails({
  game,
  onChanged,
}: {
  readonly game: TeamGameDetail;
  readonly onChanged: () => void;
}) {
  const t = useTeamsText();
  const { transport } = useHoomaFrontend();
  const load = useMemo(
    () =>
      game.challenge &&
      (game.status === "CONFIRMED" || game.status === "COMPLETED" || game.status === "ABANDONED")
        ? (signal: AbortSignal) =>
            request<MatchScore | null>(
              transport,
              `/api/v1/officiating/records/games/${encodeURIComponent(game.id)}`,
              { signal },
            )
        : null,
    [transport, game.challenge, game.status, game.id],
  );
  const sporting = useVisibleSportingRead(load, needsMatchScoreRefresh);
  const unofficialApi = useMemo(() => createTeamGameApi(transport), [transport]);
  const [resultRefresh, setResultRefresh] = useState(0);
  const readUnofficial = useMemo(
    () =>
      !sporting &&
      game.challenge &&
      game.scheduledAt &&
      (game.status === "CONFIRMED" || game.status === "COMPLETED")
        ? (signal: AbortSignal) => unofficialApi.unofficialResult(game.id, signal)
        : null,
    [unofficialApi, game.id, game.challenge, game.scheduledAt, game.status, sporting],
  );
  const unofficial = useVisibleSportingRead(readUnofficial, watchUnofficial, resultRefresh);
  const unofficialScore = unofficial?.confirmed ? unofficial.score : null;
  const status = STATUS[game.status];
  const format = FOOTBALL_FORMATS.find((candidate) => candidate === game.format);
  return (
    <>
      <div className="challenge-list">
        <TeamMatchCard
          statusLabel={t(
            unofficial?.score && !unofficial.confirmed ? "gameUnofficialPending" : status.text,
          )}
          statusTone={status.tone}
          home={game.homeTeam}
          away={game.awayTeam}
          {...(sporting
            ? {
                centerLabel: `${sporting.score.home} : ${sporting.score.away}`,
                scoreVisible: true,
                scoreboardSupplement: (
                  <p
                    className="team-game__score-status"
                    data-sporting-status={sporting.status}
                    role="status"
                  >
                    {t(SPORTING_STATUS[sporting.status])}{" "}
                    <strong>
                      {sporting.score.home} : {sporting.score.away}
                    </strong>
                  </p>
                ),
              }
            : unofficialScore
              ? {
                  centerLabel: `${unofficialScore.home} : ${unofficialScore.away}`,
                  scoreVisible: true,
                  scoreboardSupplement: <p>{t("gameUnofficialResult")}</p>,
                }
              : {})}
          dateLabel={game.scheduledAt ? friendlyDate(game.scheduledAt) : t("timeLater")}
          formatLabel={format ? footballFormatLabel(format) : null}
          venue={game.place?.name || game.venueName || game.address || t("placeLater")}
          message={game.challenge?.message ?? null}
        >
          {game.place || game.challenge ? (
            <>
              {game.challenge && !unofficialScore ? (
                <a className="primary" href={`/teams/games/${encodeURIComponent(game.id)}/referee`}>
                  {t("gameRefereeBoard")}
                </a>
              ) : null}
              {game.place ? (
                <a href={`/pitch/${encodeURIComponent(game.place.id)}`}>{t("viewPitch")}</a>
              ) : null}
            </>
          ) : null}
        </TeamMatchCard>
      </div>
      {unofficial?.canPropose ? (
        <TeamGameUnofficialControl
          key={game.id}
          result={unofficial}
          home={game.homeTeam.name}
          away={game.awayTeam.name}
          save={async (input) => {
            try {
              const result = await unofficialApi.saveUnofficialResult(game.id, input);
              if (result.confirmed) onChanged();
            } finally {
              setResultRefresh((value) => value + 1);
            }
          }}
        />
      ) : null}
      {game.place ? <PitchVenueDirections placeId={game.place.id} /> : null}
      <TeamGameTacticsPanel
        key={game.id}
        gameId={game.id}
        scheduledAt={game.scheduledAt}
        teams={{ HOME: game.homeTeam, AWAY: game.awayTeam }}
        onGameChanged={onChanged}
      />
      {game.challenge && game.status === "CONFIRMED" ? (
        <FixtureBroadcastEditor
          key={game.id}
          checkAccess
          endpoint={`/api/v1/teams/games/${encodeURIComponent(game.id)}/broadcast`}
        />
      ) : null}
      <TeamGameMatchWhistlePanel key={`${game.id}-whistle`} gameId={game.id} />
      {game.challenge ? (
        <TeamGameLeaderChat key={game.challenge.id} challengeId={game.challenge.id} />
      ) : null}
    </>
  );
}
