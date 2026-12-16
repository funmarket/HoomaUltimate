import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import { TeamDiscoveryCard, TeamMatchCard } from "@hooma/ui/team";
import type { ManagedTeam, PublicTeamSummary, TeamChallengeSummary, TeamGameSummary } from "../api";
import { useHoomaFrontend } from "../context";
import { useManagedTeamImages } from "./use-managed-team-images";
import { PlusIcon, SearchIcon } from "../help/HelpIcons";
import { PageBanner } from "../page-banner/PageBanner";
import { friendlyDate } from "./team-format";
import { useTeamsText } from "./use-teams-text";
import { TeamsMenuArtwork, type TeamsTab } from "./TeamsMenuArtwork";

// SVG dividers define the five columns. Only the trophy extends above the side rails.
const TEAMS_MENU_VIEWBOX = { width: 1970, height: 376 } as const;
const TEAMS_MENU_HOTSPOTS = {
  discover: { x: 0, y: 105, width: 414, height: 271 },
  mine: { x: 414, y: 105, width: 356, height: 271 },
  tournaments: { x: 770, y: 0, width: 430, height: 376 },
  games: { x: 1200, y: 105, width: 356, height: 271 },
  requests: { x: 1556, y: 105, width: 414, height: 271 },
} as const;

function teamsMenuHotspotStyle(name: keyof typeof TEAMS_MENU_HOTSPOTS): CSSProperties {
  const { x, y, width, height } = TEAMS_MENU_HOTSPOTS[name];
  return {
    left: `${(x / TEAMS_MENU_VIEWBOX.width) * 100}%`,
    top: `${(y / TEAMS_MENU_VIEWBOX.height) * 100}%`,
    width: `${(width / TEAMS_MENU_VIEWBOX.width) * 100}%`,
    height: `${(height / TEAMS_MENU_VIEWBOX.height) * 100}%`,
  };
}

function fixtureStatusLabel(status: string): string {
  if (status === "SCHEDULING") return "Time to agree";
  return status.charAt(0) + status.slice(1).toLowerCase().replaceAll("_", " ");
}

function fixtureStatusTone(status: string): "accent" | "gold" | "neutral" {
  if (status === "CONFIRMED") return "accent";
  return status === "SCHEDULING" ? "gold" : "neutral";
}

function challengeStatusLabel(status: string): string {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

function challengeStatusTone(status: string): "accent" | "gold" | "neutral" {
  if (status === "ACCEPTED") return "accent";
  return status === "PENDING" ? "gold" : "neutral";
}

function report(reason: unknown): string {
  return reason instanceof Error ? reason.message : "Unexpected Teams error";
}

export function TeamsPage() {
  const t = useTeamsText();
  const { api, authenticationHref } = useHoomaFrontend();
  const [tab, setTab] = useState<TeamsTab>("discover");
  const [teams, setTeams] = useState<PublicTeamSummary[]>([]);
  const [myTeams, setMyTeams] = useState<PublicTeamSummary[]>([]);
  const discoveryGeneration = useRef(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [managedTeams, setManagedTeams] = useState<ManagedTeam[]>([]);
  const [incoming, setIncoming] = useState<TeamChallengeSummary[]>([]);
  const [outgoing, setOutgoing] = useState<TeamChallengeSummary[]>([]);
  const [games, setGames] = useState<TeamGameSummary[]>([]);
  const [resolvedSession, setResolvedSession] = useState<{
    api: typeof api;
    user: MeResponse | null;
    isCurrent: () => boolean;
  } | null>(null);
  const session = resolvedSession?.api === api ? resolvedSession : null;
  const me = session?.user ?? null;
  const [memberStateSession, setMemberStateSession] = useState<typeof resolvedSession>(null);
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [houma, setHouma] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [city, houma].filter((value) => value.trim()).length;
  const [loading, setLoading] = useState(true);
  const [memberLoading, setMemberLoading] = useState(false);
  const [actingChallengeId, setActingChallengeId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [memberError, setMemberError] = useState("");
  const [notice, setNotice] = useState("");

  const managedIds = useMemo(() => new Set(managedTeams.map((team) => team.id)), [managedTeams]);
  const managedImages = useManagedTeamImages(myTeams);
  const challenges = useMemo(() => {
    const byId = new Map<string, TeamChallengeSummary>();
    for (const challenge of [...incoming, ...outgoing]) byId.set(challenge.id, challenge);
    return [...byId.values()];
  }, [incoming, outgoing]);
  const pendingIncomingCount = useMemo(
    () =>
      me && memberStateSession === session
        ? incoming.filter((challenge) => challenge.status === "PENDING").length
        : 0,
    [incoming, me, memberStateSession, session],
  );

  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then((response) => {
        if (active) setResolvedSession({ api, user: response, isCurrent: () => active });
      })
      .catch((reason) => {
        if (active) setMemberError(report(reason));
      });
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(() => {
    // A cursor and all its pending pages belong to this query, even if filters later repeat.
    const generation = discoveryGeneration.current;
    setNextCursor(null);
    setLoading(true);
    setError(null);
    void api.teams
      .publicList({ search, city, houma, limit: 30 })
      .then((response) => {
        if (generation !== discoveryGeneration.current) return;
        setTeams(response.items);
        setNextCursor(response.nextCursor);
      })
      .catch((reason) => {
        if (generation === discoveryGeneration.current)
          setError(reason instanceof Error ? reason.message : "");
      })
      .finally(() => {
        if (generation === discoveryGeneration.current) setLoading(false);
      });
    return () => {
      discoveryGeneration.current += 1;
    };
  }, [api, search, city, houma]);

  useEffect(() => {
    if (!me) {
      setMyTeams([]);
      setManagedTeams([]);
      setIncoming([]);
      setOutgoing([]);
      setGames([]);
      setMemberStateSession(null);
      setMemberLoading(false);
      return;
    }
    void reloadMemberState();
  }, [session]);

  async function reloadMemberState() {
    if (!session?.user || !session.isCurrent()) return;
    setMemberLoading(true);
    setMemberError("");
    try {
      const [mine, managed, incomingRows, outgoingRows, gameRows] = await Promise.all([
        api.teams.mine(),
        api.teams.managed(),
        api.teams.incomingChallenges(),
        api.teams.outgoingChallenges(),
        api.teams.games(),
      ]);
      // A previous account may finish reading after the current one.
      if (!session.isCurrent()) return;
      setMyTeams(mine);
      setManagedTeams(managed);
      setIncoming(incomingRows);
      setOutgoing(outgoingRows);
      setGames(gameRows);
      setMemberStateSession(session);
    } catch (reason) {
      if (session.isCurrent()) setMemberError(report(reason));
    } finally {
      if (session.isCurrent()) setMemberLoading(false);
    }
  }

  async function loadMore() {
    if (!nextCursor || loading) return;
    const generation = discoveryGeneration.current;
    setLoading(true);
    setError(null);
    try {
      const response = await api.teams.publicList({
        search,
        city,
        houma,
        cursor: nextCursor,
        limit: 30,
      });
      if (generation !== discoveryGeneration.current) return;
      setTeams((current) => [...current, ...response.items]);
      setNextCursor(response.nextCursor);
    } catch (reason) {
      if (generation === discoveryGeneration.current)
        setError(reason instanceof Error ? reason.message : "");
    } finally {
      if (generation === discoveryGeneration.current) setLoading(false);
    }
  }

  async function respondToChallenge(id: string, action: "accept" | "decline" | "cancel") {
    setActingChallengeId(id);
    setMemberError("");
    setNotice("");
    try {
      if (action === "accept") await api.teams.acceptChallenge(id);
      else if (action === "decline") await api.teams.declineChallenge(id);
      else await api.teams.cancelChallenge(id);
      setNotice(
        `Challenge ${action === "accept" ? "accepted" : action === "decline" ? "declined" : "cancelled"}.`,
      );
      await reloadMemberState();
    } catch (reason) {
      setMemberError(report(reason));
    } finally {
      setActingChallengeId("");
    }
  }

  const signInHref = authenticationHref("/teams");
  const memberGate = (
    <div className="hooma-lane--content">
      <div className="member-gate teams-member-surface">
        <strong>Sign in to use this Team section.</strong>
        <span className="muted">
          Discover stays public. Member sections require authentication.
        </span>
        {signInHref ? (
          <a className="hooma-outline-control hooma-action" href={signInHref}>
            Sign in
          </a>
        ) : (
          <span className="muted">Open HOOMA through Telegram to authenticate.</span>
        )}
      </div>
    </div>
  );

  return (
    <div className="page teams-page">
      <div className="teams-navigation">
        <PageBanner placementId="TEAMS_TOP" className="page-banner--teams" />
        <div className="hooma-lane--nav">
          <nav className="teams-menu" aria-label={t("sections")}>
            <TeamsMenuArtwork selected={tab} />
            <button
              className="teams-menu__hit"
              style={teamsMenuHotspotStyle("discover")}
              aria-label={t("discover")}
              aria-pressed={tab === "discover"}
              type="button"
              onClick={() => setTab("discover")}
            />
            <button
              className="teams-menu__hit"
              style={teamsMenuHotspotStyle("mine")}
              aria-label={t("mine")}
              aria-pressed={tab === "mine"}
              type="button"
              onClick={() => setTab("mine")}
            />
            <Link
              className="teams-menu__hit"
              style={teamsMenuHotspotStyle("tournaments")}
              aria-label={t("tournaments")}
              to="/tournaments"
            />
            <button
              className="teams-menu__hit"
              style={teamsMenuHotspotStyle("games")}
              aria-label={t("games")}
              aria-pressed={tab === "games"}
              type="button"
              onClick={() => setTab("games")}
            />
            <button
              className="teams-menu__hit"
              style={teamsMenuHotspotStyle("requests")}
              aria-label={pendingIncomingCount ? `Requests ${pendingIncomingCount}` : "Requests"}
              aria-pressed={tab === "requests"}
              type="button"
              onClick={() => setTab("requests")}
            >
              {pendingIncomingCount ? (
                <span className="teams-menu__badge" aria-hidden="true">
                  {pendingIncomingCount}
                </span>
              ) : null}
            </button>
          </nav>
        </div>
      </div>

      {notice ? (
        <div className="hooma-lane--content">
          <div className="success-box">{notice}</div>
        </div>
      ) : null}
      {error !== null ? (
        <div className="hooma-lane--content">
          <div className="error-box">{error || t("teamsError")}</div>
        </div>
      ) : null}

      {tab === "discover" ? (
        <>
          <div className="hooma-lane--content">
            <div className="teams-discover-tools">
              <div className="teams-search-row">
                <label className="teams-search">
                  <SearchIcon width="20" height="20" />
                  <input
                    type="search"
                    aria-label={t("search")}
                    enterKeyHint="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t("searchHint")}
                  />
                </label>
                <button
                  type="button"
                  className="teams-filter-toggle"
                  aria-label={
                    activeFilters ? t("activeFilters", { count: activeFilters }) : t("filters")
                  }
                  aria-expanded={filtersOpen}
                  aria-controls="teams-filter-fields"
                  data-active={activeFilters > 0 || undefined}
                  onClick={() => setFiltersOpen((open) => !open)}
                >
                  <svg
                    aria-hidden="true"
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M2 5h6m4 0h10M8 2v6M2 12h12m4 0h4m-8-3v6M2 19h4m4 0h12M6 16v6" />
                  </svg>
                </button>
              </div>
              <div className="teams-filter-fields" id="teams-filter-fields" hidden={!filtersOpen}>
                <label className="field">
                  <span>{t("city")}</span>
                  <input
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder={t("anyCity")}
                  />
                </label>
                <label className="field">
                  <span>{t("houma")}</span>
                  <input
                    value={houma}
                    onChange={(event) => setHouma(event.target.value)}
                    placeholder={t("anyHouma")}
                  />
                </label>

                <button
                  type="button"
                  disabled={!city && !houma}
                  onClick={() => {
                    setCity("");
                    setHouma("");
                  }}
                >
                  {t("clearFilters")}
                </button>
              </div>
              <div className="teams-section-heading">
                <h2>{t("discoverTitle")}</h2>
                <a href="/teams/new">
                  <PlusIcon width="18" height="18" />
                  {t("create")}
                </a>
              </div>
            </div>
          </div>

          {loading && !teams.length ? (
            <div className="hooma-lane--content">
              <div className="state-card">
                <strong>{t("loadingTeams")}</strong>
              </div>
            </div>
          ) : null}
          {!loading && !teams.length && error === null ? (
            <div className="hooma-lane--content">
              <div className="state-card">
                <strong>{t("empty")}</strong>
                <p className="muted">{t("searchAgain")}</p>
              </div>
            </div>
          ) : null}
          {teams.length ? (
            <div className="hooma-lane--content">
              <div className="team-discovery-grid">
                {teams.map((team) => (
                  <TeamDiscoveryCard
                    key={team.id}
                    id={team.id}
                    name={team.name}
                    badgeUrl={team.badgeUrl}
                    bannerUrl={team.bannerUrl}
                    city={team.city}
                    houma={team.houma}
                    motto={team.motto}
                    playerCount={team._count.players}
                    memberPreview={team.memberPreview}
                    labels={{
                      visibility: t("publicTeam"),
                      defaultMotto: t("motto"),
                      playerCountLabel: t(team._count.players === 1 ? "player" : "players"),
                      view: t("view"),
                      challenge: t("challenge"),
                    }}
                    challengeHref={
                      me && managedTeams.some((managed) => managed.id !== team.id)
                        ? `/teams/control?challengedTeamId=${encodeURIComponent(team.id)}`
                        : null
                    }
                  />
                ))}
              </div>
            </div>
          ) : null}
          {nextCursor ? (
            <div className="hooma-lane--content teams-load-more-lane">
              <button
                className="button secondary teams-load-more"
                type="button"
                disabled={loading}
                onClick={() => void loadMore()}
              >
                {loading ? t("loading") : t("more")}
              </button>
            </div>
          ) : null}
        </>
      ) : null}

      {tab === "mine" ? (
        !me ? (
          memberGate
        ) : (
          <div className="hooma-lane--content">
            <section className="teams-flat" aria-label="Your Teams">
              <div className="teams-flat__head">
                <h2>Your Teams</h2>
              </div>
              {memberError ? <div className="error-box">{memberError}</div> : null}
              {memberLoading ? <p className="muted">Loading your Teams…</p> : null}
              {!memberLoading && !myTeams.length ? <p className="muted">No Teams yet.</p> : null}
              {myTeams.length ? (
                <div className="team-discovery-grid">
                  {myTeams.map((team) => (
                    <TeamDiscoveryCard
                      key={team.id}
                      id={team.id}
                      name={team.name}
                      badgeUrl={managedImages.get(team.id)?.badgeUrl ?? team.badgeUrl}
                      bannerUrl={managedImages.get(team.id)?.bannerUrl ?? team.bannerUrl}
                      city={team.city}
                      houma={team.houma}
                      motto={team.motto}
                      playerCount={team._count.players}
                      memberPreview={team.memberPreview}
                    />
                  ))}
                </div>
              ) : null}
            </section>
          </div>
        )
      ) : null}

      {tab === "requests" ? (
        !me ? (
          memberGate
        ) : (
          <div className="hooma-lane--content">
            <section className="teams-flat" aria-label="Team requests">
              <div className="teams-flat__head">
                <h2>Team requests</h2>
                <a
                  className="hooma-outline-control hooma-action"
                  data-light-action="management"
                  href="/teams/control"
                >
                  Open Control Room
                </a>
              </div>
              {memberError ? <div className="error-box">{memberError}</div> : null}
              {memberLoading ? <p className="muted">Loading requests…</p> : null}
              {!memberLoading && !challenges.length ? (
                <p className="muted">No Team requests yet.</p>
              ) : null}
              <div className="challenge-list">
                {challenges.map((challenge) => {
                  const incomingChallenge = managedIds.has(challenge.challengedTeamId);
                  const outgoingChallenge = managedIds.has(challenge.challengerTeamId);
                  const location =
                    challenge.place?.name || challenge.venueName || challenge.address;
                  return (
                    <TeamMatchCard
                      key={challenge.id}
                      eyebrow={incomingChallenge ? "Incoming" : "Outgoing"}
                      statusLabel={challengeStatusLabel(challenge.status)}
                      statusTone={challengeStatusTone(challenge.status)}
                      home={challenge.challengerTeam}
                      away={challenge.challengedTeam}
                      dateLabel={friendlyDate(challenge.proposedAt)}
                      formatLabel={challenge.format.replaceAll("_", " ")}
                      venue={location}
                      message={challenge.message}
                    >
                      {challenge.status === "PENDING" && incomingChallenge ? (
                        <>
                          <button
                            className="primary"
                            type="button"
                            disabled={actingChallengeId === challenge.id}
                            onClick={() => void respondToChallenge(challenge.id, "accept")}
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={actingChallengeId === challenge.id}
                            data-light-action="danger"
                            onClick={() => void respondToChallenge(challenge.id, "decline")}
                          >
                            Decline
                          </button>
                        </>
                      ) : null}
                      {challenge.status === "PENDING" && outgoingChallenge ? (
                        <button
                          type="button"
                          disabled={actingChallengeId === challenge.id}
                          data-light-action="danger"
                          onClick={() => void respondToChallenge(challenge.id, "cancel")}
                        >
                          Cancel
                        </button>
                      ) : null}
                      {challenge.place ? (
                        <a href={`/pitch/${challenge.place.id}`}>View Pitch</a>
                      ) : null}
                    </TeamMatchCard>
                  );
                })}
              </div>
            </section>
          </div>
        )
      ) : null}

      {tab === "games" ? (
        !me ? (
          memberGate
        ) : (
          <div className="hooma-lane--content">
            <section className="teams-flat teams-games" aria-label="Team games">
              <div className="teams-flat__head">
                <h2>Games</h2>
                <a
                  className="hooma-outline-control hooma-action"
                  data-light-action="management"
                  href="/teams/control"
                >
                  Control Room
                </a>
              </div>
              {memberError ? <div className="error-box">{memberError}</div> : null}
              {memberLoading ? <p className="muted">Loading games…</p> : null}
              {!memberLoading && !games.length ? (
                <p className="muted">No accepted Team games yet.</p>
              ) : null}
              <div className="game-list">
                {games.map((game) => {
                  const location = game.place?.name || game.venueName || game.address;
                  return (
                    <TeamMatchCard
                      key={game.id}
                      statusLabel={fixtureStatusLabel(game.status)}
                      statusTone={fixtureStatusTone(game.status)}
                      home={game.homeTeam}
                      away={game.awayTeam}
                      dateLabel={friendlyDate(game.scheduledAt)}
                      formatLabel={game.format ? game.format.replaceAll("_", " ") : null}
                      venue={location}
                      href={`/teams/games/${encodeURIComponent(game.id)}`}
                    >
                      {game.place ? <a href={`/pitch/${game.place.id}`}>View Pitch</a> : null}
                      <a className="primary" href={`/teams/games/${encodeURIComponent(game.id)}`}>
                        View game
                      </a>
                    </TeamMatchCard>
                  );
                })}
              </div>
            </section>
          </div>
        )
      ) : null}
    </div>
  );
}
