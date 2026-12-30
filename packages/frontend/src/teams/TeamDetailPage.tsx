import type { TeamMatchRecords } from "@hooma/contracts/officiating";
import { useVisibleSportingRead } from "../officiating/use-visible-sporting-read";
import { request } from "../http";
import { TeamSeasonStats } from "./TeamSeasonStats";
import { TeamGamesPanel } from "./TeamGamesPanel";
import { TeamRoomWhistleBoard } from "../whistle/HoomaWhistleBoard";
import { PitchGroupBookingCards } from "../pitch/PitchGroupBookingCards";
import { Link, useLocation } from "react-router-dom";
import { readFixtureReturn } from "../tournaments/tournament-navigation";
import { useEffect, useMemo, useState } from "react";
import { TeamBadge, TeamBanner, TeamPeopleIcon, TeamPinIcon } from "@hooma/ui/team";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import type { ManagedTeam, TeamControlDetail } from "../api";
import { TeamLineupPitch } from "./TeamLineupPitch";
import { TeamJoinRequestButton } from "./TeamJoinRequestButton";

import { useTeamsText } from "./use-teams-text";

export function TeamDetailPage({ teamId }: { readonly teamId: string }) {
  const t = useTeamsText();
  const { api } = useHoomaFrontend();
  const account = useIdentityScope();
  const location = useLocation();
  const tournamentReturn = readFixtureReturn(location.state);
  const fixtureReturn = readFixtureReturn(location.state?.fixtureReturn);
  const [team, setTeam] = useState<TeamControlDetail | null>(null);
  const [managedTeams, setManagedTeams] = useState<ManagedTeam[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void api.teams
      .publicDetail(teamId)
      .then((response) => {
        if (active) setTeam(response);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    void api.teams
      .managed()
      .then((response) => {
        if (active) setManagedTeams(response);
      })
      .catch(() => {
        if (active) setManagedTeams([]);
      });
    return () => {
      active = false;
    };
  }, [api, teamId]);

  const roleByUser = useMemo(
    () => new Map(team?.responsibilities.map((row) => [row.userId, row.role] as const) ?? []),
    [team],
  );
  const canManage = managedTeams.some((candidate) => candidate.id === teamId);
  const publishedLineup = team?.lineups?.[0] ?? null;

  if (error !== null)
    return (
      <div className="hooma-lane--content">
        <div className="error-box">{error || t("teamError")}</div>
      </div>
    );
  if (loading || !team || team.id !== teamId)
    return (
      <div className="hooma-lane--content">
        <div className="state-card">
          <strong>{t("loadingTeam")}</strong>
        </div>
      </div>
    );

  return (
    <div className="page team-profile-page">
      <div className="hooma-lane--media">
        <section className="team-profile-hero">
          <TeamBanner name={team.name} src={team.bannerUrl} className="team-profile-hero-media" />
          <TeamBadge name={team.name} src={team.badgeUrl} className="team-profile-badge" />
          <div className="team-profile-copy">
            <span className="eyebrow">{t("teamProfile")}</span>
            <h1>{team.name}</h1>
            <p>{team.motto || t("motto")}</p>
            {team.city || team.houma ? (
              <ul className="team-profile-places">
                {team.city ? (
                  <li>
                    <TeamPinIcon />
                    <span>{team.city}</span>
                  </li>
                ) : null}
                {team.houma ? (
                  <li>
                    <TeamPeopleIcon />
                    <span>{team.houma}</span>
                  </li>
                ) : null}
              </ul>
            ) : null}
          </div>
          <div className="team-profile-actions">
            {canManage ? (
              <a className="team-profile-action is-primary" href="/teams/control">
                Coach Control Room
              </a>
            ) : null}
            {canManage ? null : <TeamJoinRequestButton teamId={team.id} />}
            {tournamentReturn ? (
              <Link
                className="team-profile-action"
                to={tournamentReturn.returnTo}
                state={fixtureReturn ?? tournamentReturn.returnState}
              >
                Back to Tournament
              </Link>
            ) : (
              <a className="team-profile-action" href="/teams">
                {t("back")}
              </a>
            )}
          </div>
        </section>
      </div>

      <div className="hooma-lane--content">
        <section className="team-profile-lineup-section">
          <span className="eyebrow">{t("matchday")}</span>
          <h2>{t("lineup")}</h2>
          <TeamLineupPitch
            teamName={team.name}
            lineup={publishedLineup}
            roster={team.players}
            t={t}
          />
        </section>
      </div>

      <div className="hooma-lane--content">
        <TeamSeasonStats key={team.id} teamId={team.id} />
        {canManage ? <TeamFootballRecords teamId={team.id} /> : null}
        <TeamGamesPanel teamId={team.id} />
        <TeamRoomWhistleBoard teamId={team.id} />
        <div className="two-col team-profile-grid">
          <section className="panel">
            <span className="eyebrow">{t("squad")}</span>
            <h2>{t("activePlayers")}</h2>
            <div className="list">
              {team.players.length ? (
                team.players.map((player) => {
                  const presentation = player.user.presentation;
                  const role = roleByUser.get(player.userId) ?? "PLAYER";
                  return (
                    <div className="list-row" key={player.userId}>
                      <div className="team-player-identity">
                        <strong>{presentation?.displayName ?? t("player")}</strong>
                        <small>
                          {presentation?.username ? `@${presentation.username}` : t("hoomaPlayer")}
                        </small>
                      </div>
                      <span
                        className={
                          role === "COACH"
                            ? "chip gold"
                            : role === "ASSISTANT"
                              ? "chip selected"
                              : "chip"
                        }
                      >
                        {t(
                          role === "COACH"
                            ? "coach"
                            : role === "ASSISTANT"
                              ? "assistant"
                              : "player",
                        )}
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="muted">{t("noPlayers")}</p>
              )}
            </div>
          </section>
          <section className="panel">
            <span className="eyebrow">{t("leadership")}</span>
            <h2>{t("responsibilities")}</h2>
            <div className="list">
              {team.responsibilities.length ? (
                team.responsibilities.map((responsibility) => (
                  <div className="list-row" key={`${responsibility.userId}-${responsibility.role}`}>
                    <div className="team-player-identity">
                      <strong>
                        {responsibility.user.presentation?.displayName ?? t("leader")}
                      </strong>
                      <small>
                        {responsibility.user.presentation?.username
                          ? `@${responsibility.user.presentation.username}`
                          : t("member")}
                      </small>
                    </div>
                    <span
                      className={responsibility.role === "COACH" ? "chip gold" : "chip selected"}
                    >
                      {t(responsibility.role === "COACH" ? "coach" : "assistant")}
                    </span>
                  </div>
                ))
              ) : (
                <p className="muted">{t("noResponsibilities")}</p>
              )}
            </div>
            {team.community ? (
              <div className="team-community-note">
                <span>{t("community")}</span>
                <strong>{team.community.name}</strong>
              </div>
            ) : null}
          </section>
        </div>
      </div>

      {account &&
      (team.players.some((player) => player.userId === account) || roleByUser.has(account)) ? (
        <PitchGroupBookingCards
          key={`${account}:${team.id}`}
          targetType="TEAM"
          targetId={team.id}
        />
      ) : null}

      <div className="hooma-lane--content">
        <section className="panel team-public-boundary">
          <span className="eyebrow">{t("publicTeam")}</span>
          <h2>{t("challengeTitle")}</h2>
          <p className="muted">{t("challengeInfo")}</p>
          <Link
            className="button secondary"
            to={
              canManage
                ? "/teams/control"
                : managedTeams.length
                  ? `/teams/control?challengedTeamId=${encodeURIComponent(team.id)}`
                  : "/teams"
            }
          >
            {canManage ? t("controls") : managedTeams.length ? t("challenge") : t("opponents")}
          </Link>
        </section>
      </div>
    </div>
  );
}

const trackTeamRecords = () => true;

function TeamFootballRecords({ teamId }: { readonly teamId: string }) {
  const { transport } = useHoomaFrontend();
  const load = useMemo(
    () => (signal: AbortSignal) =>
      request<TeamMatchRecords>(
        transport,
        `/api/v1/officiating/records/teams/${encodeURIComponent(teamId)}`,
        { signal },
      ),
    [transport, teamId],
  );
  const stats = useVisibleSportingRead(load, trackTeamRecords);
  if (!stats || (!stats.liveMatches && !stats.playedMatches)) return null;
  return (
    <section className="team-profile-lineup-section" aria-label="Football records">
      <h2>Football records</h2>
      <p>
        {stats.wins} wins · {stats.draws} draws · {stats.losses} losses · {stats.cleanSheets} clean
        sheets
      </p>
      <p>
        {stats.goals} goals · {stats.assists} assists · {stats.fouls} fouls · {stats.yellowCards}{" "}
        yellow · {stats.redCards} red
      </p>
      {stats.liveMatches ? <p role="status">Event totals include live matches</p> : null}
    </section>
  );
}
