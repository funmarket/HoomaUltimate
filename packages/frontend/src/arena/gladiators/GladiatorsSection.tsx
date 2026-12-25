import { useState } from "react";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { sportLabel } from "../../athletes/sports";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import { useArenaEnrollment } from "../use-arena-enrollment";
import { useArenaSports } from "../use-arena-sports";
import { CHALLENGE_SPORTS, type ArenaVisit } from "../use-athlete-actions";
import { GladiatorCard, GladiatorFrame } from "./GladiatorCard";
import { GladiatorWall } from "./GladiatorWall";
import "../arena-list.css";

/** The wall of Gladiator cards: yours first, then the athletes who chose to be shown. */
export function GladiatorsSection(visit: ArenaVisit) {
  const { me } = visit;
  const { authenticationHref } = useHoomaFrontend();
  const { enrollment, setEnrollment, error, retry } = useArenaEnrollment(me?.id ?? null);
  const { choose, form } = useArenaSports(enrollment, setEnrollment);
  const [sport, setSport] = useState<AthletesSport | null>(null);

  function ownCard() {
    if (sport && !enrollment?.sports.includes(sport)) return null;
    if (me && enrollment?.enrolled)
      return (
        <GladiatorCard
          athlete={{
            ...me.presentation,
            photoUrl: enrollment.photoUrl ?? me.presentation.photoUrl,
            nickname: enrollment.nickname,
            sports: enrollment.sports,
          }}
          passportHref={arenaPath.athlete(me.presentation.username)}
          own={{ shown: enrollment.shown }}
        />
      );
    const signInHref = me ? null : authenticationHref(arenaPath.gladiators());
    if (me ? !enrollment : !signInHref) return null;
    return (
      <GladiatorFrame
        label="Join Arena"
        athlete={me?.presentation ?? null}
        foot={
          signInHref ? (
            <a className="gladiator-card__action gladiator-card__action--lead" href={signInHref}>
              SIGN IN TO JOIN
            </a>
          ) : (
            <button
              type="button"
              className="gladiator-card__action gladiator-card__action--lead"
              onClick={choose}
            >
              CHOOSE MY SPORTS
            </button>
          )
        }
      >
        <span className="gladiator-card__caption">YOUR PLACE</span>
        <h3 className="gladiator-card__name">JOIN ARENA</h3>
        <p className="gladiator-card__text">
          Choose what you do, then challenge other athletes. You decide who sees you.
        </p>
      </GladiatorFrame>
    );
  }

  return (
    <>
      {form}
      <h2 className="arena-heading">Gladiators</h2>
      <div className="arena-filter" role="group" aria-label="Sport">
        {[null, ...CHALLENGE_SPORTS].map((value) => (
          <button
            key={value ?? "ALL"}
            type="button"
            className="hooma-touch-action hooma-touch-action--selection"
            aria-pressed={sport === value}
            onClick={() => setSport(value)}
          >
            {value ? sportLabel(value) : "All"}
          </button>
        ))}
      </div>
      {error ? (
        <div className="arena-note" role="alert">
          <p>{error}</p>
          <button type="button" className="hooma-touch-action" onClick={retry}>
            Try again
          </button>
        </div>
      ) : null}
      <GladiatorWall
        {...visit}
        first={ownCard()}
        sport={sport}
        mySports={enrollment?.sports ?? (error ? [] : null)}
        address={arenaPath.gladiators()}
        empty={
          sport
            ? `No one ${enrollment?.shown ? "else " : ""}shown for ${sportLabel(sport)} yet.`
            : enrollment?.shown
              ? "You are the first one here."
              : enrollment?.enrolled
                ? "No athletes here yet. Show yourself from My Passport to be the first."
                : "No athletes here yet."
        }
      />
    </>
  );
}
