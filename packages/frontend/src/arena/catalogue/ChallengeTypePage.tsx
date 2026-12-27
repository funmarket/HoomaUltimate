import { useEffect, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { ARENA_RULE_SET_IDS, arenaRules, type ArenaRuleSet } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import { arenaPath, challengeSlug } from "../arena-path";
import { arenaSport } from "../arena-sport";
import { challengeName, challengeRule, challengeSize } from "../challenges/arena-challenge-text";
import { PublicChallenges } from "../challenges/PublicChallenges";
import { GladiatorWall } from "../gladiators/GladiatorWall";
import type { ArenaVisit } from "../use-athlete-actions";
import "../arena-parts.css";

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
  const address = arenaPath.catalogue(ruleSet);
  const signInHref = visit.me ? null : authenticationHref(address);
  return (
    <GladiatorWall
      {...visit}
      address={address}
      sport={sport}
      mySports={[sport]}
      ruleSet={ruleSet}
      empty={`No one shown for ${arenaSport(sport)} yet.`}
      above={(begin) => (
        <>
          <div className="arena-canvas">
            <Link className="hooma-back-link" to={arenaPath.catalogue()}>
              All types
            </Link>
            <header className="arena-head">
              <h2 ref={title} tabIndex={-1}>
                {challengeName(ruleSet)}
              </h2>
              <small>{challengeSize(ruleSet)}</small>
            </header>
            <p className="arena-note">{challengeRule(ruleSet)}</p>
          </div>
          <div className="arena-actions">
            {signInHref ? (
              <a className="arena-cta" href={signInHref}>
                SIGN IN TO CHALLENGE
              </a>
            ) : (
              <button
                type="button"
                className="arena-cta"
                onClick={() => begin({ kind: "CHALLENGE", ruleSet })}
              >
                CHALLENGE SOMEONE
              </button>
            )}
          </div>
        </>
      )}
      below={
        <PublicChallenges
          {...visit}
          title="On HOOMA"
          state={null}
          ruleSet={ruleSet}
          address={address}
          empty="No public challenge of this type yet."
        />
      }
    />
  );
}
