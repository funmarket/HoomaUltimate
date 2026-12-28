import { lazy, useState } from "react";
import { createPortal } from "react-dom";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import type { ArenaOpenChallenge } from "@hooma/contracts/arena-open";
import { PlayFlowBoundary } from "../../events/PlayFlowOpening";
import type { ArenaFormStart } from "./ArenaForm";

const ArenaForms = lazy(() =>
  import("./ArenaForms").then((module) => ({ default: module.ArenaForms })),
);

/** Opens a challenge form over the page it was started from; Back returns there. */
export function useArenaForm({
  onDone,
  onPosted,
}: {
  readonly onDone: (challenge: ArenaChallenge) => void;
  /** A challenge that now looks for an opponent. Only a new one can be posted that way. */
  readonly onPosted?: (post: ArenaOpenChallenge) => void;
}) {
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
            <ArenaForms
              key={opening}
              start={start}
              onClose={close}
              onDone={(challenge) => {
                close();
                onDone(challenge);
              }}
              onPosted={(post) => {
                close();
                onPosted?.(post);
              }}
            />
          </PlayFlowBoundary>,
          document.body,
        )
      : null,
  };
}
