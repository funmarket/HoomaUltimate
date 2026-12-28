import { Link } from "react-router-dom";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import { ArenaSheet } from "../ArenaSheet";
import { athleteName } from "../athlete-name";
import type { AthleteAction, AthleteActions } from "../use-athlete-actions";
import { GladiatorCard } from "./GladiatorCard";

/** An athlete's Gladiator card, opened from the wall or from their Passport. */
export function GladiatorSheet({
  athlete,
  actions,
  passportHref,
  onClose,
}: {
  readonly athlete: ArenaAthlete;
  readonly actions: AthleteActions;
  /** Null on their Passport itself, and when they did not link the two. */
  readonly passportHref: string | null;
  readonly onClose: () => void;
}) {
  // The card closes first, so what a button opens is not left behind it.
  const after = (action: AthleteAction): AthleteAction => ({
    ...action,
    act: () => {
      onClose();
      action.act();
    },
  });
  return (
    <ArenaSheet title={athleteName(athlete)} onClose={onClose}>
      <div className="gladiator-sheet">
        <GladiatorCard
          athlete={athlete}
          actions={{
            challenge: after(actions.challenge),
            whistle: actions.whistle && after(actions.whistle),
          }}
        />
        <p>@{athlete.username}</p>
        {passportHref ? (
          <Link className="gladiator-card__quiet" to={passportHref}>
            Athlete Passport
          </Link>
        ) : null}
      </div>
    </ArenaSheet>
  );
}
