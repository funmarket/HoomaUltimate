import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import { TeamDiscoveryCard, TeamMatchCard } from "@hooma/ui";
import type { ManagedTeam, PublicTeamSummary, TeamChallengeSummary, TeamGameSummary } from "../api";
import { useHoomaFrontend } from "../context";
import { useManagedTeamImages } from "./use-managed-team-images";
import { PageBanner } from "../page-banner/PageBanner";
import { friendlyDate } from "./team-format";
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
  const { api, authenticationHref } = useHoomaFrontend();
  const [tab, setTab] = useState<TeamsTab>("discover");
  const [teams, setTeams] = useState<PublicTeamSummary[]>([]);
  const [myTeams, setMyTeams] = useState<PublicTeamSummary[]>([]);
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
  const activeFilters = [search, city, houma].filter((value) => value.trim()).length;
  const [loading, setLoading] = useState(true);
  const [memberLoading, setMemberLoading] = useState(false);
  const [actingChallengeId, setActingChallengeId] = useState("");
  const [error, setError] = useState("");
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
    let active = true;
    setLoading(true);
    setError("");
    void api.teams
      .publicList({ search, city, houma, limit: 30 })
      .then((response) => {
        if (!active) return;
        setTeams(response.items);
        setNextCursor(response.nextCursor);
      })
      .catch((reason) => {
        if (active) setError(report(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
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
    setLoading(true);
    setError("");
    try {
      const response = await api.teams.publicList({
        search,
        city,
        houma,
        cursor: nextCursor,
        limit: 30,
      });
      setTeams((current) => [...current, ...response.items]);
      setNextCursor(response.nextCursor);
    } catch (reason) {
      setError(report(reason));
    } finally {
      setLoading(false);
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
          <nav className="teams-menu" aria-label="Teams sections">
            <TeamsMenuArtwork selected={tab} />
            <button
              className="teams-menu__hit"
              style={teamsMenuHotspotStyle("discover")}
              aria-label="Discover"
              aria-pressed={tab === "discover"}
              type="button"
              onClick={() => setTab("discover")}
            />
            <button
              className="teams-menu__hit"
              style={teamsMenuHotspotStyle("mine")}
              aria-label="My Teams"
              aria-pressed={tab === "mine"}
              type="button"
              onClick={() => setTab("mine")}
            />
            <Link
              className="teams-menu__hit"
              style={teamsMenuHotspotStyle("tournaments")}
              aria-label="Tournaments"
              to="/tournaments"
            />
            <button
              className="teams-menu__hit"
              style={teamsMenuHotspotStyle("games")}
              aria-label="Games"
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
      {error ? (
        <div className="hooma-lane--content">
          <div className="error-box">{error}</div>
        </div>
      ) : null}

      {tab === "discover" ? (
        <>
          <div className="hooma-lane--content">
            <section
              className={filtersOpen ? "teams-filter-bar panel is-open" : "teams-filter-bar panel"}
            >
              <button
                type="button"
                className="teams-filter-toggle"
                aria-expanded={filtersOpen}
                aria-controls="teams-filter-fields"
                onClick={() => setFiltersOpen((open) => !open)}
              >
                <span>Search &amp; filters</span>
                {activeFilters ? (
                  <b aria-label={`${activeFilters} active`}>{activeFilters}</b>
                ) : null}
                <i aria-hidden="true" />
              </button>
              <div className="teams-filter-fields" id="teams-filter-fields">
                <label className="field">
                  <span>Search</span>
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Team, city or houma"
                  />
                </label>
                <label className="field">
                  <span>City</span>
                  <input
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder="Any city"
                  />
                </label>
                <label className="field">
                  <span>Houma</span>
                  <input
                    value={houma}
                    onChange={(event) => setHouma(event.target.value)}
                    placeholder="Any houma"
                  />
                </label>
              </div>
            </section>
          </div>

          <div className="hooma-lane--content">
            <div className="teams-section-heading">
              <div>
                <span className="eyebrow">BUILD YOUR SIDE</span>
                <p className="muted">Team creation now has its own page.</p>
              </div>
              <a className="button" data-light-action="positive" href="/teams/new">
                Create A Team
              </a>
            </div>
          </div>

          {loading && !teams.length ? (
            <div className="hooma-lane--content">
              <div className="state-card">
                <strong>Loading Teams…</strong>
              </div>
            </div>
          ) : null}
          {!loading && !teams.length && !error ? (
            <div className="hooma-lane--content">
              <div className="state-card">
                <strong>No Teams found.</strong>
                <p className="muted">Try a different search, city or houma.</p>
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
                {loading ? "Loading…" : "Load more Teams"}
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
            <section className="teams-flat" aria-label="Team games">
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
