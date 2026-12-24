import { useState, type FormEvent } from "react";
import type { OfficiatingState, PrivateRefereeParticipantAdd } from "@hooma/contracts/officiating";
import type { BoardCommandOutcome } from "./use-referee-board";

export type PrivatePlayerDraft = {
  nickname: string;
  number: string;
  registeredUsername: string;
  role: "STARTER" | "BENCH";
};

export function emptyPrivatePlayer(
  role: PrivatePlayerDraft["role"] = "STARTER",
): PrivatePlayerDraft {
  return { nickname: "", number: "", registeredUsername: "", role };
}

export function privatePlayerInput(player: PrivatePlayerDraft) {
  return {
    role: player.role,
    ...(player.nickname.trim() && { nickname: player.nickname.trim() }),
    ...(player.number && { number: Number(player.number) }),
    ...(player.registeredUsername.trim() && {
      registeredUsername: player.registeredUsername.trim(),
    }),
  };
}

export function PrivatePlayerFields({
  label,
  player,
  update,
}: {
  label: string;
  player: PrivatePlayerDraft;
  update: (patch: Partial<PrivatePlayerDraft>) => void;
}) {
  return (
    <>
      <label className="hooma-field">
        Nickname (optional)
        <input
          dir="auto"
          aria-label={`${label} nickname`}
          maxLength={80}
          value={player.nickname}
          onChange={(event) => update({ nickname: event.target.value })}
        />
      </label>
      <label className="hooma-field">
        Shirt number (optional)
        <input
          type="number"
          aria-label={`${label} shirt number`}
          min={1}
          max={999}
          step={1}
          value={player.number}
          onChange={(event) => update({ number: event.target.value })}
        />
      </label>
      <label className="hooma-field">
        HOOMA username (optional)
        <input
          dir="ltr"
          aria-label={`${label} HOOMA username`}
          maxLength={65}
          autoCapitalize="none"
          autoComplete="off"
          value={player.registeredUsername}
          onChange={(event) => update({ registeredUsername: event.target.value })}
        />
      </label>
      <label className="hooma-field">
        Role
        <select
          value={player.role}
          onChange={(event) =>
            update({ role: event.target.value === "BENCH" ? "BENCH" : "STARTER" })
          }
        >
          <option value="STARTER">Starter</option>
          <option value="BENCH">Bench</option>
        </select>
      </label>
    </>
  );
}

export function PrivateFixtureRoster({
  state,
  busy,
  onAdd,
  onRedact,
}: {
  state: OfficiatingState;
  busy: boolean;
  onAdd: (
    input: Omit<PrivateRefereeParticipantAdd, "expectedRevision">,
  ) => Promise<BoardCommandOutcome>;
  onRedact: (playerId: string) => Promise<BoardCommandOutcome>;
}) {
  const [player, setPlayer] = useState(() => emptyPrivatePlayer("BENCH"));
  const [side, setSide] = useState<"HOME" | "AWAY">("HOME");
  const [consent, setConsent] = useState(false);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState("");
  const selectedSide = side === "HOME" ? "home" : "away";
  async function add(event: FormEvent) {
    event.preventDefault();
    if (!consent || busy) return;
    setFeedback("");
    const outcome = await onAdd({ ...privatePlayerInput(player), side, consentAttested: true });
    if (outcome === "applied") {
      setPlayer(emptyPrivatePlayer("BENCH"));
      setConsent(false);
      setAdding(false);
      setFeedback("Player added to this match.");
    }
  }
  return (
    <details className="referee-board-panel__sheet">
      <summary>Private players and label privacy</summary>
      <p>Redacting a player keeps the shirt number, match events and score unchanged.</p>
      {(["home", "away"] as const).map((teamSide) => (
        <section key={teamSide} className="private-referee__roster">
          <h3 dir="auto">{state.fixture[teamSide].name}</h3>
          {state.lineup[teamSide].players.map((row) => (
            <div key={row.userId} className="referee-board-panel__row">
              <bdi>{row.name ?? "Numbered player"}</bdi>
              <button
                type="button"
                className="referee-board-panel__action"
                disabled={busy}
                onClick={async () => {
                  setFeedback("");
                  if ((await onRedact(row.userId)) === "applied")
                    setFeedback("Player redacted in the match and shared stats.");
                }}
              >
                Remove display label
              </button>
            </div>
          ))}
        </section>
      ))}
      {state.phase === "READY" && !state.fixture.completed ? (
        <>
          <button
            type="button"
            className="referee-board-panel__action"
            aria-expanded={adding}
            disabled={busy}
            onClick={() => setAdding(!adding)}
          >
            {adding ? "Cancel adding player" : "Add fixture player"}
          </button>
          {adding ? (
            <form className="private-referee__form" onSubmit={(event) => void add(event)}>
              <label className="hooma-field">
                Side
                <select
                  value={side}
                  onChange={(event) => setSide(event.target.value === "AWAY" ? "AWAY" : "HOME")}
                >
                  <option value="HOME">{state.fixture.home.name}</option>
                  <option value="AWAY">{state.fixture.away.name}</option>
                </select>
              </label>
              <PrivatePlayerFields
                label="New player"
                player={player}
                update={(patch) => setPlayer({ ...player, ...patch })}
              />
              <label className="private-referee__consent">
                <input
                  type="checkbox"
                  required
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                I confirm this player, or their guardian if a minor, agrees to participate and to
                let signed-in HOOMA users see their chosen label and recorded match events.
              </label>
              {state.lineup[selectedSide].players.length >= 50 ? (
                <p>This side already has 50 players.</p>
              ) : null}
              <button
                type="submit"
                className="referee-board-panel__action"
                disabled={busy || !consent || state.lineup[selectedSide].players.length >= 50}
              >
                Save fixture player
              </button>
            </form>
          ) : null}
        </>
      ) : null}
      {feedback ? <p role="status">{feedback}</p> : null}
    </details>
  );
}
