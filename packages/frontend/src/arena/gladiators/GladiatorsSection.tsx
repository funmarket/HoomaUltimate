import { useEffect, useState } from "react";
import { ARENA_RULE_SET_IDS } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import { arenaSport } from "../arena-sport";
import { athleteName } from "../athlete-name";
import { useArenaEnrollment } from "../use-arena-enrollment";
import { useArenaSports } from "../use-arena-sports";
import type { ArenaVisit } from "../use-athlete-actions";
import { JoinGladiatorCard, OwnGladiatorCard } from "./GladiatorCard";
import { GladiatorSearch } from "./GladiatorSearch";
import { GladiatorWall } from "./GladiatorWall";
import "../arena-list.css";

/** How long typing must pause before the names are searched. */
const TYPING_PAUSE_MS = 300;

/** The wall of Gladiator cards: yours first, then the athletes who chose to be shown. */
export function GladiatorsSection(visit: ArenaVisit) {
  const { me } = visit;
  const { authenticationHref } = useHoomaFrontend();
  const { enrollment, setEnrollment, error, retry } = useArenaEnrollment(me?.id ?? null);
  const { choose, form } = useArenaSports(enrollment, setEnrollment);
  const [sport, setSport] = useState<AthletesSport | null>(null);
  const [typed, setTyped] = useState("");
  const [name, setName] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setName(typed.trim()), TYPING_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const signInHref = me ? null : authenticationHref(arenaPath.gladiators());

  function ownCard() {
    if (me && enrollment?.enrolled) {
      const athlete = {
        ...me.presentation,
        photoUrl: enrollment.photoUrl ?? me.presentation.photoUrl,
        nickname: enrollment.nickname,
        sports: enrollment.sports,
      };
      const found =
        (!sport || athlete.sports.includes(sport)) &&
        [athleteName(athlete), athlete.displayName, athlete.username].some((one) =>
          one.toLowerCase().includes(name.toLowerCase()),
        );
      return found ? (
        <OwnGladiatorCard
          athlete={athlete}
          shown={enrollment.shown}
          passportHref={arenaPath.athlete(athlete.username)}
        />
      ) : null;
    }
    // Looking for someone is no moment to be asked to join.
    if (sport || name || (me ? !enrollment : !signInHref)) return null;
    return (
      <JoinGladiatorCard>
        {signInHref ? (
          <a className="gladiator-card__duel" href={signInHref}>
            SIGN IN TO JOIN
          </a>
        ) : (
          <button type="button" className="gladiator-card__duel" onClick={choose}>
            JOIN ARENA
          </button>
        )}
      </JoinGladiatorCard>
    );
  }

  function emptyText() {
    if (name) return "No Gladiator matches. Clear the search or pick All.";
    if (sport)
      return `No one ${enrollment?.shown ? "else " : ""}shown for ${arenaSport(sport)} yet.`;
    if (enrollment?.shown) return "You are the first one here.";
    return enrollment?.enrolled
      ? "No athletes here yet. Show yourself from My Passport to be the first."
      : "No athletes here yet.";
  }

  return (
    <>
      {form}
      <GladiatorWall
        {...visit}
        above={(begin) => (
          <>
            <GladiatorSearch
              typed={typed}
              onType={setTyped}
              sport={sport}
              onSport={setSport}
              signInHref={signInHref}
              onNew={() =>
                begin({
                  kind: "CHALLENGE",
                  ruleSet: ARENA_RULE_SET_IDS[0],
                  offers: ARENA_RULE_SET_IDS,
                })
              }
            />
            {error ? (
              <div className="arena-canvas arena-note" role="alert">
                <p>{error}</p>
                <button type="button" className="hooma-touch-action" onClick={retry}>
                  Try again
                </button>
              </div>
            ) : null}
          </>
        )}
        first={ownCard()}
        sport={sport}
        name={name}
        mySports={enrollment?.sports ?? (error ? [] : null)}
        address={arenaPath.gladiators()}
        empty={emptyText()}
      />
    </>
  );
}
