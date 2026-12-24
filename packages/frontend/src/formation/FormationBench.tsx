import type { ReactNode } from "react";
import { PlayerPortrait, type FormationPlayer } from "./PlayerPortrait";
import "./formation-pitch.css";

/** The players next to the pitch, under it in the same card. */
export function FormationBench({
  label,
  title,
  count,
  players,
  children,
}: {
  readonly label?: string;
  readonly title: string;
  readonly count: ReactNode;
  readonly players: readonly (FormationPlayer & { readonly id: string })[];
  /** What to show under the players: the empty message or a hint. */
  readonly children?: ReactNode;
}) {
  return (
    <section className="formation-bench" aria-label={label ?? title}>
      <div className="formation-bench__header">
        <strong>{title}</strong>
        <span>{count}</span>
      </div>
      {players.length ? (
        <ul className="formation-bench__players">
          {players.map((player) => (
            <li className="formation-bench-player" key={player.id}>
              <span className="formation-bench-player__portrait" aria-hidden="true">
                <PlayerPortrait player={player} />
              </span>
              <span>{player.name}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </section>
  );
}
