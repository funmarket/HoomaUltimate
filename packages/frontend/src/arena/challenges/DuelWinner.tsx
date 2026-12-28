import type { MeResponse } from "@hooma/contracts";
import { useArena, type Person } from "../arena-context";
import { shortName } from "../athlete-name";
import "../arena-parts.css";

/** Challenges the winner of a result, from wherever that result is shown. */
export function DuelWinner({
  winner,
  me,
  address,
}: {
  readonly winner: Person;
  readonly me: MeResponse | null;
  /** Where a guest returns after signing in. */
  readonly address: string;
}) {
  const { actionsFor } = useArena();
  if (winner.username === me?.presentation.username) return null;
  const { href, act } = actionsFor(winner, { address }).challenge;
  const words = `DUEL ${shortName(winner).toUpperCase()}`;
  return (
    <div className="arena-actions">
      {href ? (
        <a className="arena-cta" href={href}>
          {words}
        </a>
      ) : (
        <button type="button" className="arena-cta" onClick={act}>
          {words}
        </button>
      )}
    </div>
  );
}
