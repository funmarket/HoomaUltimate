import type { ArenaAthlete } from "@hooma/contracts/arena";
import { useArena } from "../arena-context";

/** The way from a Passport to the athlete's Gladiator card, where the challenges are. */
export function PassportGladiatorCard({ athlete }: { readonly athlete: ArenaAthlete }) {
  const { openCard } = useArena();
  return (
    <button
      type="button"
      className="passport-action passport-action--lead"
      onClick={() => openCard(athlete, { tone: "passport" })}
    >
      <span className="passport-action__helmet" aria-hidden="true" />
      Gladiator Card
    </button>
  );
}
