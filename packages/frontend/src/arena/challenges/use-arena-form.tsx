import { lazy, useState } from "react";
import { createPortal } from "react-dom";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { PlayFlowBoundary } from "../../events/PlayFlowOpening";
import type { ArenaFormStart } from "./ArenaForm";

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
