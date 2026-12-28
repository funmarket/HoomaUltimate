import { useEffect, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import { arenaRules } from "@hooma/contracts/arena";
import { useArena } from "../arena-context";
import { useHoomaFrontend } from "../../context";
import { arenaPath, challengeSlug } from "../arena-path";
import { arenaSport } from "../arena-sport";
import {
  challengeName,
  challengeRule,
  challengeSize,
  CHALLENGE_TYPES,
  type ChallengeType,
} from "../challenges/arena-challenge-text";
import { PublicChallenges } from "../challenges/PublicChallenges";
import { GladiatorWall } from "../gladiators/GladiatorWall";
import { ChallengeRules } from "../challenges/WrittenRules";
import "../arena-parts.css";

/** The challenge named in the address. */
export function ChallengeTypeRoute({ me }: { readonly me: MeResponse | null }) {
  const { challenge } = useParams();
  const type = CHALLENGE_TYPES.find((one) => challengeSlug(one) === challenge);
  if (type) return <ChallengeTypePage key={type} type={type} me={me} />;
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
function ChallengeTypePage({
  type,
  me,
}: {
  readonly type: ChallengeType;
  readonly me: MeResponse | null;
}) {
  const { authenticationHref } = useHoomaFrontend();
  const { begin } = useArena();
  const title = useRef<HTMLHeadingElement>(null);
  // The list it was chosen from is gone: start reading at the top of this page.
  useEffect(() => title.current?.focus(), []);
  // An own challenge belongs to no sport.
  const ruleSet = type === "OWN" ? null : type;
  const sport = ruleSet ? arenaRules(ruleSet).sport : null;
  const address = arenaPath.catalogue(type);
  const signInHref = me ? null : authenticationHref(address);
  return (
    <GladiatorWall
      me={me}
      address={address}
      sport={sport}
      type={type}
      empty={sport ? `No one shown for ${arenaSport(sport)} yet.` : "No athletes here yet."}
      above={
        <>
          <div className="arena-canvas">
            <Link className="hooma-back-link" to={arenaPath.catalogue()}>
              All types
            </Link>
            <header className="arena-head">
              <h2 ref={title} tabIndex={-1}>
                {challengeName(type)}
              </h2>
              <small>{challengeSize(type)}</small>
            </header>
            <p className="arena-note">{challengeRule(type)}</p>
            {ruleSet ? <ChallengeRules ruleSet={ruleSet} /> : null}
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
                onClick={() => begin({ kind: "NEW", type })}
              >
                CHALLENGE SOMEONE
              </button>
            )}
          </div>
        </>
      }
      below={
        ruleSet ? (
          <PublicChallenges
            me={me}
            title="On HOOMA"
            state={null}
            ruleSet={ruleSet}
            address={address}
            empty="No public challenge of this type yet."
          />
        ) : null
      }
    />
  );
}
