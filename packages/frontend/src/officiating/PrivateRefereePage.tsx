import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { PrivateRefereeFixtureCreate } from "@hooma/contracts/officiating";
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
  const account = useIdentityScope();
  if (!account) return null;
  return <PrivateRefereeWorkspace key={`${account}:${fixtureId}`} fixtureId={fixtureId} />;
}

function PrivateRefereeWorkspace({ fixtureId }: { fixtureId: string }) {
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
  const mounted = useRef(true);
  const pending = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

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
        <RefereeBoardPanel api={api} tournamentId={fixtureId} matchId={fixtureId} />
      ) : (
        <form className="panel private-referee__form" onSubmit={(event) => void create(event)}>
          <h1>Create private match</h1>
          <p>
            Only you can view this fixture and its report. Leave player labels or shirt numbers
            blank to use fixture-local numbers.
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
      )}
    </main>
  );
}
