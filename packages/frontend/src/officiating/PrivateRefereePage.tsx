import { HoomaBackIcon } from "@hooma/ui/shell";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useHoomaTranslation } from "@hooma/ui";
import type { PrivateRefereeShare } from "@hooma/contracts/officiating";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createTeamsApi } from "../teams/api";
import { createRefereeBoardApi } from "./api";
import { RefereeBoardPanel } from "./RefereeBoardPanel";
import { PrivateFixtureTeamPicker, type PrivateTeamDraft } from "./PrivateFixtureTeamPicker";
import {
  emptyPrivatePlayer,
  privatePlayerInput,
  PrivatePlayerFields,
  type PrivatePlayerDraft,
} from "./PrivateFixtureRoster";
import "../forms/hooma-form.css";
import "./private-referee.css";

type DraftPlayer = PrivatePlayerDraft & { key: number };

export function PrivateRefereePage({ fixtureId }: { fixtureId: string }) {
  const account = useIdentityScope() ?? null;
  return (
    <PrivateRefereeWorkspace
      key={`${account ?? "anonymous"}:${fixtureId}`}
      fixtureId={fixtureId}
      account={account}
    />
  );
}

function PrivateRefereeWorkspace({
  fixtureId,
  account,
}: {
  fixtureId: string;
  account: string | null;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const { language } = useHoomaTranslation();
  const isArabic = language === "ar";
  const api = useMemo(() => createRefereeBoardApi(transport, "PRIVATE"), [transport]);
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const hireRequestId = query.get("hire");
  const nextKey = useRef(2);
  const [home, setHome] = useState<DraftPlayer[]>([{ key: 0, ...emptyPrivatePlayer() }]);
  const [away, setAway] = useState<DraftPlayer[]>([{ key: 1, ...emptyPrivatePlayer() }]);
  const [rosterMode, setRosterMode] = useState<"LINEUP" | "TEAM_ONLY">("LINEUP");
  const [homeTeam, setHomeTeam] = useState<PrivateTeamDraft>({ kind: "EXTERNAL", name: "" });
  const [awayTeam, setAwayTeam] = useState<PrivateTeamDraft>({ kind: "EXTERNAL", name: "" });
  const searchTeams = useMemo(() => createTeamsApi(transport).publicList, [transport]);
  const homeTeamId = homeTeam.kind === "HOOMA" ? (homeTeam.team?.id ?? null) : null;
  const awayTeamId = awayTeam.kind === "HOOMA" ? (awayTeam.team?.id ?? null) : null;
  const [scheduledAt, setScheduledAt] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [share, setShare] = useState<PrivateRefereeShare | null>(null);
  const [shareLoading, setShareLoading] = useState(fixtureId !== "new");
  const [shareMessage, setShareMessage] = useState("");
  const [shareVersion, setShareVersion] = useState(0);
  const [shareError, setShareError] = useState("");
  const refreshShare = useCallback(() => setShareVersion((version) => version + 1), []);
  useEffect(() => {
    if (fixtureId === "new") return;
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshShare();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [fixtureId, refreshShare]);
  const mounted = useRef(true);
  const pending = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (fixtureId === "new") return;
    let active = true;
    const controller = new AbortController();
    setShareError("");
    api
      .readPrivateFixtureShare(fixtureId, account !== null, controller.signal)
      .then((result) => {
        if (active) setShare(result);
      })
      .catch((cause) => {
        if (active) setShareError(protectedError(cause, "Unable to load this match"));
      })
      .finally(() => {
        if (active) setShareLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [account, api, fixtureId, protectedError, shareVersion]);

  async function shareFixture() {
    const shareKey = (share?.access === "FULL" ? share.management?.shareToken : null) ?? fixtureId;
    const url = `${window.location.origin}/referee/private/${encodeURIComponent(shareKey)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "HOOMA match report", url });
        setShareMessage("Match link shared.");
      } else {
        await navigator.clipboard.writeText(url);
        setShareMessage("Match link copied.");
      }
    } catch {
      setShareMessage("Unable to share this link from this device.");
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!consent || pending.current) return;
    const homeName = homeTeam.kind === "EXTERNAL" ? homeTeam.name.trim() : "";
    const awayName = awayTeam.kind === "EXTERNAL" ? awayTeam.name.trim() : "";
    if ((!homeName && !homeTeamId) || (!awayName && !awayTeamId)) {
      setError(
        isArabic
          ? "اختار فريق من HOOMA ولا اكتب اسمو للجهتين."
          : "Select a HOOMA Team or enter an external name for each side.",
      );
      return;
    }
    if (rosterMode === "LINEUP") {
      for (const [index, players] of [home, away].entries()) {
        const side = index === 0 ? "Home" : "Away";
        if (!players.some((player) => player.role === "STARTER")) {
          setError(`${side}: choose at least one starter.`);
          return;
        }
        const blank = players.findIndex(
          (player) => !player.nickname.trim() && !player.registeredUsername.trim(),
        );
        if (blank >= 0) {
          setError(`${side} player ${blank + 1}: add a nickname or HOOMA username.`);
          return;
        }
      }
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api.createPrivateFixture({
        ...(homeTeamId ? { homeTeamId } : { homeName }),
        ...(awayTeamId ? { awayTeamId } : { awayName }),
        rosterMode,
        home: rosterMode === "TEAM_ONLY" ? [] : home.map(privatePlayerInput),
        away: rosterMode === "TEAM_ONLY" ? [] : away.map(privatePlayerInput),
        consentAttested: true,
        ...(hireRequestId && { hireRequestId }),
        ...(scheduledAt && { scheduledAt: new Date(scheduledAt).toISOString() }),
      });
      if (mounted.current)
        navigate(`/referee/private/${encodeURIComponent(result.id)}`, {
          replace: true,
        });
    } catch (cause) {
      if (mounted.current) setError(protectedError(cause, "Unable to create private fixture"));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const sideForm = (
    name: string,
    players: DraftPlayer[],
    setPlayers: (next: DraftPlayer[]) => void,
  ) => {
    const update = (key: number, patch: Partial<DraftPlayer>) =>
      setPlayers(players.map((player) => (player.key === key ? { ...player, ...patch } : player)));
    return (
      <fieldset className="private-referee__side">
        <legend>{name} players</legend>
        {players.map((player, index) => (
          <div className="private-referee__player" key={player.key}>
            <PrivatePlayerFields
              label={`${name} player ${index + 1}`}
              player={player}
              update={(patch) => update(player.key, patch)}
            />
            <button
              className="referee-board-panel__action"
              type="button"
              disabled={busy || players.length === 1}
              onClick={() => setPlayers(players.filter((row) => row.key !== player.key))}
            >
              Remove player
            </button>
          </div>
        ))}
        <button
          className="referee-board-panel__action"
          type="button"
          disabled={busy || players.length >= 50}
          onClick={() =>
            setPlayers([
              ...players,
              {
                key: nextKey.current++,
                ...emptyPrivatePlayer(),
              },
            ])
          }
        >
          Add player
        </button>
      </fieldset>
    );
  };

  return (
    <div className="hooma-lane--content private-referee">
      {account && (fixtureId === "new" || (share?.access === "FULL" && share.management)) ? (
        <Link className="hooma-back-link" to="/referee/center/my-games">
          <HoomaBackIcon />
          Back to Referee Center
        </Link>
      ) : null}
      {fixtureId !== "new" ? (
        <section
          className="panel private-referee__share"
          aria-labelledby="shared-match-title"
          dir="ltr"
        >
          {shareLoading ? <p>Loading match…</p> : null}
          {share ? (
            <>
              <div className="private-referee__share-heading">
                <div>
                  <h1 id="shared-match-title">
                    <bdi className="private-referee__team-title">
                      {share.access === "FULL" && share.homeBadgeUrl ? (
                        <img src={share.homeBadgeUrl} loading="lazy" alt="" />
                      ) : null}
                      {share.homeName}
                    </bdi>{" "}
                    <span aria-hidden="true">{isArabic ? "ضد" : "vs"}</span>{" "}
                    <bdi className="private-referee__team-title">
                      {share.access === "FULL" && share.awayBadgeUrl ? (
                        <img src={share.awayBadgeUrl} loading="lazy" alt="" />
                      ) : null}
                      {share.awayName}
                    </bdi>
                  </h1>
                  {share.scheduledAt ? <p>{new Date(share.scheduledAt).toLocaleString()}</p> : null}
                </div>
                <button
                  type="button"
                  className="referee-board-panel__action"
                  onClick={() => void shareFixture()}
                >
                  Share
                </button>
              </div>
              {share.access === "FULL" && share.management ? null : share.score ? (
                <p
                  className="private-referee__score"
                  aria-label={`Score ${share.score.home} to ${share.score.away}`}
                >
                  {share.score.home} : {share.score.away}
                </p>
              ) : (
                <p>Match not started</p>
              )}
              {shareError ? null : share.access === "TEASER" ? (
                <div className="private-referee__account-gate">
                  {share.redactedLabels.length ? (
                    <p dir={isArabic ? "rtl" : "ltr"}>
                      {isArabic ? "أرقام اللاعبين:" : "Participant labels:"}{" "}
                      <bdi>{share.redactedLabels.join(", ")}</bdi>
                    </p>
                  ) : null}
                  <p dir={isArabic ? "rtl" : "ltr"}>
                    {isArabic
                      ? "سجّل الدخول أو اعمل حساب مجاني باش تشوف إحصائيات الماتش الكل"
                      : "Sign in or create a free HOOMA account to view full match stats"}
                  </p>
                  <div className="private-referee__gate-actions">
                    <Link
                      to={`/login?returnTo=${encodeURIComponent(`/referee/private/${fixtureId}`)}`}
                    >
                      Sign in
                    </Link>
                    <Link
                      to={`/register?returnTo=${encodeURIComponent(`/referee/private/${fixtureId}`)}`}
                    >
                      Create a free account
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {share.redactedLabels.length ? (
                    <p>Redacted participant labels: {share.redactedLabels.join(", ")}</p>
                  ) : null}
                  {share.stats ? (
                    <div className="private-referee__stats">
                      <h2>Match stats</h2>
                      {(
                        [
                          ["Goals", "goals"],
                          ["Assists", "assists"],
                          ["Yellow cards", "yellowCards"],
                          ["Red cards", "redCards"],
                          ["Fouls", "fouls"],
                          ["Substitutions", "substitutions"],
                        ] as const
                      ).map(([label, key]) => (
                        <div className="private-referee__stat-row" key={key}>
                          <span>{label}</span>
                          <span>{share.stats!.home[key]}</span>
                          <span>{share.stats!.away[key]}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p>Match stats will appear after kickoff.</p>
                  )}
                  <div className="private-referee__events">
                    <h2>Match events</h2>
                    {share.events.map((event, index) => (
                      <p key={`${event.periodNumber}:${event.clockSeconds}:${index}`}>
                        <time>{Math.floor(event.clockSeconds / 60)}′</time>
                        <span>
                          {event.kind === "SUB"
                            ? "Substitution"
                            : event.kind === "CARD"
                              ? event.cardKind === "YELLOW"
                                ? "Yellow card"
                                : event.cardKind === "RED"
                                  ? "Red card"
                                  : "Warning"
                              : event.kind === "FOUL"
                                ? "Foul"
                                : "Goal"}
                        </span>
                        <span>
                          {event.playerName ?? ""}
                          {event.incomingName ? ` → ${event.incomingName}` : ""}
                          {event.assistName ? ` · Assist: ${event.assistName}` : ""}
                        </span>
                        <span>
                          {event.side === "HOME"
                            ? share.homeName
                            : event.side === "AWAY"
                              ? share.awayName
                              : "Unattributed"}
                        </span>
                      </p>
                    ))}
                    {!share.events.length ? <p>No match events recorded.</p> : null}
                  </div>
                </>
              )}
              {shareMessage ? <p role="status">{shareMessage}</p> : null}
            </>
          ) : null}
          {shareError ? (
            <div>
              <p role="alert">{shareError}</p>
              <button type="button" className="referee-board-panel__action" onClick={refreshShare}>
                Retry
              </button>
            </div>
          ) : null}
          {share?.access === "FULL" && share.management ? (
            <RefereeBoardPanel
              api={api}
              tournamentId={share.management.fixtureId}
              matchId={share.management.fixtureId}
              onPrivateChange={refreshShare}
            />
          ) : null}
        </section>
      ) : account ? (
        <form className="panel private-referee__form" onSubmit={(event) => void create(event)}>
          <h1>Create private match</h1>
          <p>
            Share a direct match link with anyone. Signed-in HOOMA users can view the match stats
            and timeline; only you can officiate, edit, or redact participant labels.
          </p>
          <PrivateFixtureTeamPicker
            side="Home"
            value={homeTeam}
            onChange={setHomeTeam}
            searchTeams={searchTeams}
            busy={busy}
            isArabic={isArabic}
          />
          <PrivateFixtureTeamPicker
            side="Away"
            value={awayTeam}
            onChange={setAwayTeam}
            searchTeams={searchTeams}
            busy={busy}
            isArabic={isArabic}
          />
          <label className="hooma-field">
            Kickoff date and time (optional)
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(event) => setScheduledAt(event.target.value)}
            />
          </label>
          <label className="hooma-field">
            {isArabic ? "كيفاش تحب تسجّل الماتش؟" : "How do you want to record this match?"}
            <select
              value={rosterMode}
              onChange={(event) => {
                setRosterMode(event.target.value === "TEAM_ONLY" ? "TEAM_ONLY" : "LINEUP");
                setConsent(false);
                setError("");
              }}
            >
              <option value="LINEUP">
                {isArabic
                  ? "التشكيلة كاملة للزوز فرق"
                  : "Full lineups · enter players on both teams"}
              </option>
              <option value="TEAM_ONLY">
                {isArabic ? "الفرق فقط، من غير أسامي لاعبين" : "Teams only · no players"}
              </option>
            </select>
          </label>
          {rosterMode === "TEAM_ONLY" ? (
            <p>
              {isArabic
                ? "الڨولات والفاولات والكروت تتحسب على الفريق. ما فماش أسامي لاعبين ولا تبديلات."
                : "Goals, fouls and cards are recorded against the team. No players or substitutions are recorded."}
            </p>
          ) : (
            <>
              <p>
                {isArabic
                  ? "لكل لاعب، اكتب اسم ولا حساب HOOMA."
                  : "Enter a nickname or HOOMA username for every player on both teams."}
              </p>
              {sideForm("Home", home, setHome)}
              {sideForm("Away", away, setAway)}
            </>
          )}
          <label className="private-referee__consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              required
            />
            {rosterMode === "TEAM_ONLY"
              ? "I confirm the players, or their guardians if minors, agree to participate and to let signed-in HOOMA users see team-level match events."
              : "I confirm the players, or their guardians if minors, agree to participate and to let signed-in HOOMA users see their chosen labels and recorded match events."}
          </label>
          {error ? <p role="alert">{error}</p> : null}
          <button className="referee-board-panel__action" type="submit" disabled={busy || !consent}>
            {busy ? "Creating…" : "Create private match"}
          </button>
        </form>
      ) : (
        <section className="panel private-referee__form">
          <h1>Create a private match</h1>
          <p>Sign in to create and officiate a fixture.</p>
          <Link to="/profile">Sign in or create a free HOOMA account</Link>
        </section>
      )}
    </div>
  );
}
