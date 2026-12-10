import { useEffect, useMemo, useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import { TeamDiscoveryCard } from "@hooma/ui";
import type { ManagedTeam, PublicTeamSummary, TeamChallengeSummary, TeamGameSummary } from "../api";
import { useHoomaFrontend } from "../context";
import { useManagedTeamImages } from "./use-managed-team-images";
import { PageBanner } from "../page-banner/PageBanner";
import { friendlyDate } from "./team-format";

type TeamsTab = "discover" | "mine" | "requests" | "games";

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
  const [me, setMe] = useState<MeResponse | null>(null);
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
    () => incoming.filter((challenge) => challenge.status === "PENDING").length,
    [incoming],
  );

  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then((response) => {
        if (active) setMe(response);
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
      return;
    }
    void reloadMemberState();
  }, [me]);

  async function reloadMemberState() {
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
      setMyTeams(mine);
      setManagedTeams(managed);
      setIncoming(incomingRows);
      setOutgoing(outgoingRows);
      setGames(gameRows);
    } catch (reason) {
      setMemberError(report(reason));
    } finally {
      setMemberLoading(false);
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
      <PageBanner placementId="TEAMS_TOP" className="page-banner--teams" />
      <div className="hooma-lane--nav">
        <nav className="teams-tabs" aria-label="Teams sections">
          <button
            className={tab === "discover" ? "teams-tab active" : "teams-tab"}
            aria-pressed={tab === "discover"}
            data-light-tab="positive"
            type="button"
            onClick={() => setTab("discover")}
          >
            Discover
          </button>
          <button
            className={tab === "mine" ? "teams-tab active" : "teams-tab"}
            aria-pressed={tab === "mine"}
            data-light-tab="people"
            type="button"
            onClick={() => setTab("mine")}
          >
            My Teams
          </button>
          <button
            className={tab === "requests" ? "teams-tab active" : "teams-tab"}
            aria-pressed={tab === "requests"}
            data-light-tab="management"
            type="button"
            onClick={() => setTab("requests")}
          >
            Requests {pendingIncomingCount ? <b>{pendingIncomingCount}</b> : null}
          </button>
          <button
            className={tab === "games" ? "teams-tab active" : "teams-tab"}
            aria-pressed={tab === "games"}
            data-light-tab="sport"
            type="button"
            onClick={() => setTab("games")}
          >
            Games
          </button>
        </nav>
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
            <section className="panel teams-member-surface">
              <span className="eyebrow">MY TEAMS</span>
              <div className="teams-section-heading">
                <div>
                  <h2>Your Teams</h2>
                  <p className="muted">Teams where you are an active player.</p>
                </div>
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
            <section className="panel teams-member-surface">
              <span className="eyebrow">COACH CONTROL ROOM</span>
              <div className="teams-section-heading">
                <div>
                  <h2>Team requests</h2>
                  <p className="muted">
                    Incoming and outgoing challenge requests for Teams you are authorized to manage.
                  </p>
                </div>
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
                    <article className="challenge-card" key={challenge.id}>
                      <div>
                        <span className="eyebrow">
                          {incomingChallenge ? "INCOMING" : "OUTGOING"} · {challenge.status}
                        </span>
                        <h3>
                          {challenge.challengerTeam.name} vs {challenge.challengedTeam.name}
                        </h3>
                        <p>
                          {challenge.format.replaceAll("_", " ")} ·{" "}
                          {friendlyDate(challenge.proposedAt)}
                        </p>
                        {location ? <p className="team-game-location">{location}</p> : null}
                        {challenge.place ? (
                          <a className="team-game-pitch-link" href={`/pitch/${challenge.place.id}`}>
                            View Pitch
                          </a>
                        ) : null}
                        {challenge.message ? <p className="muted">{challenge.message}</p> : null}
                      </div>
                      {challenge.status === "PENDING" ? (
                        <div className="challenge-actions">
                          {incomingChallenge ? (
                            <>
                              <button
                                className="hooma-outline-control hooma-action hooma-outline-control--primary"
                                type="button"
                                disabled={actingChallengeId === challenge.id}
                                onClick={() => void respondToChallenge(challenge.id, "accept")}
                              >
                                Accept
                              </button>
                              <button
                                className="hooma-outline-control hooma-action"
                                type="button"
                                disabled={actingChallengeId === challenge.id}
                                data-light-action="danger"
                                onClick={() => void respondToChallenge(challenge.id, "decline")}
                              >
                                Decline
                              </button>
                            </>
                          ) : null}
                          {outgoingChallenge ? (
                            <button
                              className="hooma-outline-control hooma-action"
                              type="button"
                              disabled={actingChallengeId === challenge.id}
                              data-light-action="danger"
                              onClick={() => void respondToChallenge(challenge.id, "cancel")}
                            >
                              Cancel
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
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
            <section className="panel teams-member-surface">
              <span className="eyebrow">MATCHDAY</span>
              <div className="teams-section-heading">
                <div>
                  <h2>Accepted games</h2>
                  <p className="muted">
                    Accepted challenges become Team games without inventing missing schedule
                    details.
                  </p>
                </div>
                <a
                  className="hooma-outline-control hooma-action"
                  data-light-action="management"
                  href="/teams/control"
                >
                  Open Control Room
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
                    <article className="team-game-card" key={game.id}>
                      <div>
                        <span className="eyebrow">{game.status}</span>
                        <h3>
                          {game.homeTeam.name} <em>vs</em> {game.awayTeam.name}
                        </h3>
                        <p>{friendlyDate(game.scheduledAt)}</p>
                        {location ? <p className="team-game-location">{location}</p> : null}
                        {game.place ? (
                          <a className="team-game-pitch-link" href={`/pitch/${game.place.id}`}>
                            View Pitch
                          </a>
                        ) : null}
                      </div>
                      <div className="team-game-actions">
                        <strong>{game.status === "SCHEDULING" ? "TBA" : "MATCH"}</strong>
                        <a
                          className="hooma-outline-control hooma-action"
                          href={`/teams/games/${encodeURIComponent(game.id)}`}
                        >
                          Open match
                        </a>
                      </div>
                    </article>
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
