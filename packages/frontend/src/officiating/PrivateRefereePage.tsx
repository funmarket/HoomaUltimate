import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type {
  PrivateRefereeFixtureCreate,
  PrivateRefereeShare,
} from "@hooma/contracts/officiating";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createRefereeBoardApi } from "./api";
import { RefereeBoardPanel } from "./RefereeBoardPanel";
import "../forms/hooma-form.css";
import "./private-referee.css";

type DraftPlayer = {
  key: number;
  nickname: string;
  number: string;
  role: "STARTER" | "BENCH";
};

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
  const api = useMemo(() => createRefereeBoardApi(transport, "PRIVATE"), [transport]);
  const navigate = useNavigate();
  const nextKey = useRef(2);
  const [home, setHome] = useState<DraftPlayer[]>([
    { key: 0, nickname: "", number: "", role: "STARTER" },
  ]);
  const [away, setAway] = useState<DraftPlayer[]>([
    { key: 1, nickname: "", number: "", role: "STARTER" },
  ]);
  const [homeName, setHomeName] = useState("");
  const [awayName, setAwayName] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [share, setShare] = useState<PrivateRefereeShare | null>(null);
  const [shareLoading, setShareLoading] = useState(fixtureId !== "new");
  const [shareMessage, setShareMessage] = useState("");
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
    setShareLoading(true);
    api
      .readPrivateFixtureShare(fixtureId, account !== null)
      .then((result) => {
        if (active) setShare(result);
      })
      .catch((cause) => {
        if (active) setError(protectedError(cause, "Unable to load this match"));
      })
      .finally(() => {
        if (active) setShareLoading(false);
      });
    return () => {
      active = false;
    };
  }, [account, api, fixtureId, protectedError]);

  async function shareFixture() {
    const url = `${window.location.origin}/referee/private/${encodeURIComponent(fixtureId)}`;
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

  function inputPlayers(players: DraftPlayer[]): PrivateRefereeFixtureCreate["home"] {
    return players.map((player) => ({
      role: player.role,
      ...(player.nickname.trim() && { nickname: player.nickname.trim() }),
      ...(player.number && { number: Number(player.number) }),
    }));
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!consent || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api.createPrivateFixture({
        homeName: homeName.trim(),
        awayName: awayName.trim(),
        home: inputPlayers(home),
        away: inputPlayers(away),
        consentAttested: true,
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
            <label className="hooma-field">
              Nickname (optional)
              <input
                dir="auto"
                value={player.nickname}
                maxLength={80}
                aria-label={`${name} player ${index + 1} nickname`}
                onChange={(e) => update(player.key, { nickname: e.target.value })}
              />
            </label>
            <label className="hooma-field">
              Shirt number (optional)
              <input
                type="number"
                min={1}
                max={999}
                step={1}
                value={player.number}
                aria-label={`${name} player ${index + 1} shirt number`}
                onChange={(e) => update(player.key, { number: e.target.value })}
              />
            </label>
            <label className="hooma-field">
              Role
              <select
                value={player.role}
                onChange={(e) =>
                  update(player.key, {
                    role: e.target.value === "BENCH" ? "BENCH" : "STARTER",
                  })
                }
              >
                <option value="STARTER">Starter</option>
                <option value="BENCH">Bench</option>
              </select>
            </label>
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
                nickname: "",
                number: "",
                role: "STARTER",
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
    <main className="hooma-lane--content private-referee">
      <Link to="/profile?refereeCenter=1">Back to Referee Center</Link>
      {fixtureId !== "new" ? (
        <section className="panel private-referee__share" aria-labelledby="shared-match-title">
          {shareLoading ? <p>Loading match…</p> : null}
          {share ? (
            <>
              <div className="private-referee__share-heading">
                <div>
                  <h1 id="shared-match-title">
                    {share.homeName} <span aria-hidden="true">vs</span> {share.awayName}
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
              {share.score ? (
                <p
                  className="private-referee__score"
                  aria-label={`Score ${share.score.home} to ${share.score.away}`}
                >
                  {share.score.home} : {share.score.away}
                </p>
              ) : (
                <p>Match not started</p>
              )}
              {share.access === "TEASER" ? (
                <div className="private-referee__account-gate">
                  {share.redactedLabels.length ? (
                    <p>Participant labels: {share.redactedLabels.join(", ")}</p>
                  ) : null}
                  <p>Sign in or create a free HOOMA account to view full match stats</p>
                  <Link
                    to={`/profile?returnTo=${encodeURIComponent(`/referee/private/${fixtureId}`)}`}
                  >
                    Sign in or create a free account
                  </Link>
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
                              ? `${event.cardKind === "YELLOW" ? "Yellow" : "Red"} card`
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
                  {share.viewerIsOwner ? (
                    <RefereeBoardPanel api={api} tournamentId={fixtureId} matchId={fixtureId} />
                  ) : null}
                </>
              )}
              {shareMessage ? <p role="status">{shareMessage}</p> : null}
            </>
          ) : !shareLoading ? (
            <p role="alert">{error || "This match could not be found."}</p>
          ) : null}
        </section>
      ) : account ? (
        <form className="panel private-referee__form" onSubmit={(event) => void create(event)}>
          <h1>Create private match</h1>
          <p>
            Share a direct match link with anyone. Signed-in HOOMA users can view the match stats
            and timeline; only you can officiate, edit, or redact participant labels.
          </p>
          <label className="hooma-field">
            Home team name
            <input
              required
              dir="auto"
              maxLength={100}
              value={homeName}
              onChange={(event) => setHomeName(event.target.value)}
            />
          </label>
          <label className="hooma-field">
            Away team name
            <input
              required
              dir="auto"
              maxLength={100}
              value={awayName}
              onChange={(event) => setAwayName(event.target.value)}
            />
          </label>
          {sideForm("Home", home, setHome)}
          {sideForm("Away", away, setAway)}
          <label className="private-referee__consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              required
            />
            I confirm the players, or their guardians if minors, consented to participate and have
            match events recorded.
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
    </main>
  );
}
