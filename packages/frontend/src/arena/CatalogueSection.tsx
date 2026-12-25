import { useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";
import type { MeResponse } from "@hooma/contracts";
import {
  ARENA_RULE_SET_IDS,
  arenaRules,
  type ArenaChallenge,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import { sportLabel } from "../athletes/sports";
import { useHoomaFrontend } from "../context";
import { AthleteList, type WhistleWindow } from "./AthleteList";
import { PublicChallenges } from "./PublicChallenges";
import { amountsText, challengeName, challengeRule } from "./arena-challenge-text";
import { useArenaForm } from "./use-arena-form";
import "../training/training-list.css";
import "./athlete-card.css";

type CatalogueProps = {
  readonly me: MeResponse | null;
  /** The challenge whose page is open, or null for the whole catalogue. */
  readonly chosen: ArenaRuleSet | null;
  readonly onChoose: (ruleSet: ArenaRuleSet | null) => void;
  readonly onSent: (challenge: ArenaChallenge) => void;
  readonly onOpen: (challenge: ArenaChallenge) => void;
  readonly Whistle?: WhistleWindow | undefined;
};

/** Every challenge two athletes can agree on, and a page for each. */
export function CatalogueSection({ chosen, ...props }: CatalogueProps) {
  if (chosen) return <ChallengePage key={chosen} ruleSet={chosen} {...props} />;
  return (
    <section className="training-list" aria-labelledby="catalogue-title">
      <h2 id="catalogue-title">Catalogue</h2>
      <ul>
        {ARENA_RULE_SET_IDS.map((ruleSet) => (
          <li key={ruleSet}>
            <button type="button" className="training-row" onClick={() => props.onChoose(ruleSet)}>
              <span>
                <strong>{challengeName(ruleSet)}</strong>
                <small>{challengeRule(ruleSet)}</small>
              </span>
              <ChevronRight aria-hidden="true" size={20} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ChallengePage({
  me,
  ruleSet,
  onChoose,
  onSent,
  onOpen,
  Whistle,
}: Omit<CatalogueProps, "chosen"> & { readonly ruleSet: ArenaRuleSet }) {
  const { authenticationHref } = useHoomaFrontend();
  const { begin, form } = useArenaForm(onSent, onOpen);
  const title = useRef<HTMLHeadingElement>(null);
  // The list it was chosen from is gone: start reading at the top of this page.
  useEffect(() => title.current?.focus(), []);
  const { sport } = arenaRules(ruleSet);
  const amounts = amountsText(ruleSet);
  const address = `/gamers?section=catalogue&type=${ruleSet}`;
  const signInHref = me ? null : authenticationHref(address);
  const primary = "hooma-touch-action hooma-touch-action--primary";
  return (
    <>
      {form}
      <section className="catalogue-page" aria-labelledby="challenge-title">
        <button type="button" className="hooma-touch-action" onClick={() => onChoose(null)}>
          All challenges
        </button>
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
      <section className="training-list" aria-labelledby="challenge-athletes">
        <h2 id="challenge-athletes">Athletes</h2>
        <AthleteList
          me={me}
          sport={sport}
          mySports={[sport]}
          ruleSet={ruleSet}
          address={address}
          empty={`No one shown for ${sportLabel(sport)} yet.`}
          begin={begin}
          Whistle={Whistle}
        />
      </section>
      <PublicChallenges title="Public challenges" ruleSet={ruleSet} />
    </>
  );
}
