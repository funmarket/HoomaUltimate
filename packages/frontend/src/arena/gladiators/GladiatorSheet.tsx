import { Link, useLocation } from "react-router-dom";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import type { AthleteAction, AthleteActions } from "../arena-context";
import { arenaPath } from "../arena-path";
import { ArenaSheet } from "../ArenaSheet";
import { athleteName } from "../athlete-name";
import { GladiatorFullCard } from "./GladiatorFullCard";

/** An athlete's Gladiator card, opened from wherever they are seen. */
export function GladiatorSheet({
  athlete,
  own,
  actions,
  onClose,
}: {
  readonly athlete: ArenaAthlete;
  readonly own: boolean;
  readonly actions: AthleteActions;
  readonly onClose: () => void;
}) {
  const { pathname } = useLocation();
  const passport = arenaPath.athlete(athlete.username);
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
      <GladiatorFullCard
        athlete={athlete}
        own={own}
        challenge={after(actions.challenge)}
        whistle={actions.whistle && after(actions.whistle)}
        passportHref={passport}
        onLeave={onClose}
      />
      {!own && athlete.passportOpen && pathname !== passport ? (
        <Link className="arena-link" to={passport} onClick={onClose}>
          Athlete Passport
        </Link>
      ) : null}
    </ArenaSheet>
  );
}
