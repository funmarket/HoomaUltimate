import { lazy, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ARENA_RULE_SET_IDS, type ArenaChallenge } from "@hooma/contracts/arena";
import { PlayFlowBoundary } from "../events/PlayFlowOpening";
import type { ArenaFormStart } from "./ArenaForm";
import { challengeName, challengeRule } from "./arena-challenge-text";
import "../training/training-list.css";

const ArenaForm = lazy(() =>
  import("./ArenaForm").then((module) => ({ default: module.ArenaForm })),
);

/** Opens a challenge form over the page it was started from; Back returns there. */
export function useArenaForm(
  onDone: (challenge: ArenaChallenge, start: ArenaFormStart) => void,
  onOpen: (challenge: ArenaChallenge) => void,
) {
  const [start, setStart] = useState<ArenaFormStart | null>(null);
  // Counts openings, so every form starts clean.
  const [opening, setOpening] = useState(0);
  const close = () => setStart(null);
  return {
    begin: (next: ArenaFormStart) => {
      setStart(next);
      setOpening((value) => value + 1);
    },
    // Outside the page element, whose own field styles would otherwise reach into the form.
    form: start
      ? createPortal(
          <PlayFlowBoundary onExit={close} overlay>
            <ArenaForm
              key={opening}
              start={start}
              open
              onClose={close}
              onOpen={(challenge) => {
                close();
                onOpen(challenge);
              }}
              onDone={(challenge) => {
                close();
                onDone(challenge, start);
              }}
            />
          </PlayFlowBoundary>,
          document.body,
        )
      : null,
  };
}

/** Every challenge two athletes can agree on. Choosing one opens its form. */
export function ArenaChallengeList({
  enabled,
  onSent,
  onOpen,
  children,
}: {
  readonly enabled: boolean;
  readonly onSent: (challenge: ArenaChallenge) => void;
  /** Shows a challenge that is already waiting. */
  readonly onOpen: (challenge: ArenaChallenge) => void;
  /** What stands under the list. */
  readonly children?: ReactNode;
}) {
  const { begin, form } = useArenaForm(onSent, onOpen);
  return (
    <section className="training-list" aria-labelledby="arena-challenge-list">
      <h2 id="arena-challenge-list">Challenge an athlete</h2>
      <ul>
        {ARENA_RULE_SET_IDS.map((ruleSet) => (
          <li key={ruleSet}>
            <button
              type="button"
              className="training-row"
              disabled={!enabled}
              onClick={() => begin({ kind: "CHALLENGE", ruleSet })}
            >
              <span>
                <strong>{challengeName(ruleSet)}</strong>
                <small>{challengeRule(ruleSet)}</small>
              </span>
              <span className="training-row__go">Challenge</span>
            </button>
          </li>
        ))}
      </ul>
      {children}
      {form}
    </section>
  );
}
