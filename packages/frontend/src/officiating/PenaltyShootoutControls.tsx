import { useRef, useState } from "react";
import type { OfficiatingPeriod, OfficiatingState } from "@hooma/contracts/officiating";

import type { BoardCommandOutcome } from "./use-referee-board";

type Command = NonNullable<OfficiatingPeriod["shootoutCommand"]>;
type Side = "HOME" | "AWAY";

export function PenaltyShootoutControls({
  state,
  busy,
  send,
}: {
  state: OfficiatingState;
  busy: boolean;
  send: (command: Command) => Promise<BoardCommandOutcome>;
}) {
  const [firstSide, setFirstSide] = useState<Side>("HOME");
  const [playerId, setPlayerId] = useState("");
  const [adminSide, setAdminSide] = useState<Side>("HOME");
  const [adminPlayer, setAdminPlayer] = useState("");
  const [replacement, setReplacement] = useState("");
  const [correctId, setCorrectId] = useState("");
  const [restartSuffix, setRestartSuffix] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const pending = useRef<{ signature: string; key: string } | null>(null);
  async function apply(action: Command["action"]) {
    const signature = JSON.stringify(action);
    const key =
      pending.current?.signature === signature
        ? pending.current.key
        : `kick-${crypto.randomUUID()}`;
    pending.current = { signature, key };
    const outcome = await send({ key, action });
    if (outcome !== "ambiguous" && pending.current?.key === key) pending.current = null;
    if (outcome === "applied") setPlayerId("");
  }
  const series = state.penaltySeries;
  if (!series) {
    if (!state.viewer.canStartShootout) return null;
    return (
      <div className="referee-board-panel__row">
        <label className="referee-board-panel__field">
          First kicking side
          <select
            value={firstSide}
            onChange={(event) => setFirstSide(event.target.value === "AWAY" ? "AWAY" : "HOME")}
          >
            <option value="HOME">{state.fixture.home.name ?? "Home"}</option>
            <option value="AWAY">{state.fixture.away.name ?? "Away"}</option>
          </select>
        </label>
        <button
          className="referee-board-panel__action"
          type="button"
          disabled={busy}
          onClick={() => void apply({ kind: "START", firstSide })}
        >
          Start penalty shootout
        </button>
      </div>
    );
  }

  const name = (side: Side) =>
    side === "HOME" ? (state.fixture.home.name ?? "Home") : (state.fixture.away.name ?? "Away");
  const players = (side: Side) => state.lineup[side === "HOME" ? "home" : "away"].players;
  const nextSide = series.nextSide;
  const correction = series.kicks.find((kick) => kick.id === correctId) ?? series.kicks.at(-1);
  const following = correction
    ? series.kicks.filter((kick) => kick.attempt > correction.attempt)
    : [];
  const replacementId = series.replacements[adminSide].includes(replacement) ? replacement : "";
  const kicker = series.nextKickers.includes(playerId) ? playerId : "";
  const outcomes = ["SCORED", "SAVED", "MISSED"] as const;
  return (
    <section aria-label="Penalty shootout">
      <p role="status">
        Penalties {series.goals.HOME}–{series.goals.AWAY} · {series.counts.HOME}–
        {series.counts.AWAY} kicks taken
      </p>
      {nextSide ? (
        <p>
          {name(nextSide)} kick next
          {series.counts[nextSide] >= series.initialKicks ? " · sudden death" : ""}
        </p>
      ) : null}
      {state.viewer.canEditShootout ? (
        <>
          {nextSide && series.nextKickers.length > 0 ? (
            <div className="referee-board-panel__row">
              <label className="referee-board-panel__field">
                Kicker
                <select value={kicker} onChange={(event) => setPlayerId(event.target.value)}>
                  <option value="">Choose an eligible player</option>
                  {players(nextSide)
                    .filter((player) => series.nextKickers.includes(player.userId))
                    .map((player) => (
                      <option key={player.userId} value={player.userId}>
                        {player.name ?? "Unnamed player"}
                      </option>
                    ))}
                </select>
              </label>
              {outcomes.map((outcome) => (
                <button
                  className="referee-board-panel__action"
                  type="button"
                  key={outcome}
                  disabled={busy || !kicker}
                  onClick={() =>
                    void apply({ kind: "KICK", side: nextSide, playerId: kicker, outcome })
                  }
                >
                  {outcome === "SCORED" ? "Scored" : outcome === "SAVED" ? "Saved" : "Missed"}
                </button>
              ))}
            </div>
          ) : nextSide ? (
            <p>Equalize the eligible sides before the next kick.</p>
          ) : null}
          {nextSide ? (
            <div className="referee-board-panel__row">
              <button
                className="referee-board-panel__action"
                type="button"
                aria-expanded={adminOpen}
                onClick={() => setAdminOpen(!adminOpen)}
              >
                Shootout eligibility and cards
              </button>
              {adminOpen ? (
                <>
                  <label className="referee-board-panel__field">
                    Side
                    <select
                      value={adminSide}
                      onChange={(event) => {
                        setAdminSide(event.target.value === "AWAY" ? "AWAY" : "HOME");
                        setAdminPlayer("");
                        setReplacement("");
                      }}
                    >
                      <option value="HOME">{name("HOME")}</option>
                      <option value="AWAY">{name("AWAY")}</option>
                    </select>
                  </label>
                  <label className="referee-board-panel__field">
                    Player
                    <select
                      value={adminPlayer}
                      onChange={(event) => setAdminPlayer(event.target.value)}
                    >
                      <option value="">Choose player</option>
                      {players(adminSide)
                        .filter((player) => series.eligible[adminSide].includes(player.userId))
                        .map((player) => (
                          <option key={player.userId} value={player.userId}>
                            {player.name ?? "Unnamed player"}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    className="referee-board-panel__action"
                    type="button"
                    disabled={busy || !adminPlayer}
                    onClick={() =>
                      void apply({ kind: "EXCLUDE", side: adminSide, playerId: adminPlayer })
                    }
                  >
                    Exclude to equalize
                  </button>
                  <button
                    className="referee-board-panel__action"
                    type="button"
                    disabled={
                      busy || !adminPlayer || !series.eligible[adminSide].includes(adminPlayer)
                    }
                    onClick={() =>
                      void apply({ kind: "KEEPER", side: adminSide, playerId: adminPlayer })
                    }
                  >
                    Record current goalkeeper
                  </button>
                  {series.keepers[adminSide] && series.replacements[adminSide].length ? (
                    <>
                      <label className="referee-board-panel__field">
                        Replace goalkeeper who cannot continue
                        <select
                          value={replacementId}
                          onChange={(event) => setReplacement(event.target.value)}
                        >
                          <option value="">Choose an eligible replacement</option>
                          {players(adminSide)
                            .filter((player) =>
                              series.replacements[adminSide].includes(player.userId),
                            )
                            .map((player) => (
                              <option key={player.userId} value={player.userId}>
                                {player.name ?? "Unnamed player"}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button
                        className="referee-board-panel__action"
                        type="button"
                        disabled={busy || !replacementId}
                        onClick={() =>
                          void apply({
                            kind: "REPLACE_KEEPER",
                            side: adminSide,
                            playerId: replacementId,
                          })
                        }
                      >
                        Replace goalkeeper
                      </button>
                    </>
                  ) : null}
                  {(["YELLOW", "RED"] as const).map((card) => (
                    <button
                      className="referee-board-panel__action"
                      type="button"
                      key={card}
                      disabled={busy || !adminPlayer}
                      onClick={() =>
                        void apply({ kind: "CARD", side: adminSide, playerId: adminPlayer, card })
                      }
                    >
                      {card === "YELLOW" ? "Yellow card" : "Red card"}
                    </button>
                  ))}
                </>
              ) : null}
            </div>
          ) : null}
          {correction ? (
            <details>
              <summary>Correct a kick</summary>
              <label className="referee-board-panel__field">
                Recorded kick
                <select
                  value={correction.id}
                  onChange={(event) => {
                    setCorrectId(event.target.value);
                    setRestartSuffix(false);
                  }}
                >
                  {series.kicks.map((kick) => (
                    <option key={kick.id} value={kick.id}>
                      {kick.attempt}. {name(kick.side)} ·{" "}
                      {players(kick.side).find((player) => player.userId === kick.playerId)?.name ??
                        "Unnamed player"}{" "}
                      · {kick.outcome.toLowerCase()}
                    </option>
                  ))}
                </select>
              </label>
              {following.length ? (
                <label className="referee-board-panel__field">
                  <input
                    type="checkbox"
                    checked={restartSuffix}
                    onChange={(event) => setRestartSuffix(event.target.checked)}
                  />
                  Void the {following.length} following kicks and record them again if required
                </label>
              ) : null}
              {([...outcomes, "VOID"] as const).map((outcome) => (
                <button
                  className="referee-board-panel__action"
                  type="button"
                  key={outcome}
                  disabled={busy}
                  onClick={() =>
                    void apply({
                      kind: "CORRECT_KICK",
                      correctsId: correction.id,
                      outcome,
                      ...(restartSuffix &&
                        following.length > 0 && {
                          voidFollowingIds: following.map((kick) => kick.id),
                        }),
                    })
                  }
                >
                  {outcome === "VOID" ? "Void selected kick" : `Mark as ${outcome.toLowerCase()}`}
                </button>
              ))}
            </details>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
