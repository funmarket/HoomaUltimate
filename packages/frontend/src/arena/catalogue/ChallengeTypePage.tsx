import { useEffect, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { ARENA_RULE_SET_IDS, arenaRules, type ArenaRuleSet } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import { arenaPath, challengeSlug } from "../arena-path";
import { arenaSport } from "../arena-sport";
import { amountsText, challengeName, challengeRule } from "../challenges/arena-challenge-text";
import { PublicChallenges } from "../challenges/PublicChallenges";
import { GladiatorWall } from "../gladiators/GladiatorWall";
import type { ArenaVisit } from "../use-athlete-actions";
import "../arena-list.css";
import "./challenge-type.css";

/** The challenge named in the address. */
export function ChallengeTypeRoute(visit: ArenaVisit) {
  const { challenge } = useParams();
  const ruleSet = ARENA_RULE_SET_IDS.find((id) => challengeSlug(id) === challenge);
  if (ruleSet) return <ChallengeTypePage key={ruleSet} ruleSet={ruleSet} {...visit} />;
  return (
    <div className="arena-canvas">
      <p role="alert">Arena has no such challenge.</p>
      <Link className="hooma-back-link" to={arenaPath.catalogue()}>
        All challenges
      </Link>
    </div>
  );
}

/** One challenge: its rule, the way to start it, who does the sport, and the public ones. */
function ChallengeTypePage({ ruleSet, ...visit }: ArenaVisit & { readonly ruleSet: ArenaRuleSet }) {
  const { authenticationHref } = useHoomaFrontend();
  const title = useRef<HTMLHeadingElement>(null);
  // The list it was chosen from is gone: start reading at the top of this page.
  useEffect(() => title.current?.focus(), []);
  const { sport } = arenaRules(ruleSet);
  const amounts = amountsText(ruleSet);
  const address = arenaPath.catalogue(ruleSet);
  const signInHref = visit.me ? null : authenticationHref(address);
  const primary = "hooma-touch-action hooma-touch-action--primary";
  return (
    <GladiatorWall
      {...visit}
      address={address}
      sport={sport}
      mySports={[sport]}
      ruleSet={ruleSet}
      empty={`No one shown for ${arenaSport(sport)} yet.`}
      above={(begin) => (
        <div className="arena-canvas">
          <section className="challenge-type" aria-labelledby="challenge-title">
            <Link className="hooma-back-link" to={arenaPath.catalogue()}>
              All challenges
            </Link>
            <h2 id="challenge-title" ref={title} tabIndex={-1}>
              {challengeName(ruleSet)}
            </h2>
            <p>{challengeRule(ruleSet)}</p>
            {amounts ? <p>{amounts}</p> : null}
            {signInHref ? (
              <a className={primary} href={signInHref}>
                Sign in to challenge
              </a>
            ) : (
              <button
                type="button"
                className={primary}
                onClick={() => begin({ kind: "CHALLENGE", ruleSet })}
              >
                Challenge by username
              </button>
            )}
          </section>
          <h2 className="arena-heading">Athletes</h2>
        </div>
      )}
      below={
        <div className="arena-canvas">
          <PublicChallenges title="Public challenges" ruleSet={ruleSet} />
        </div>
      }
    />
  );
}
