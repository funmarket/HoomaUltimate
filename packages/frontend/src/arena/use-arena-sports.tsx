import { lazy, useState } from "react";
import { createPortal } from "react-dom";
import type { ArenaEnrollment } from "@hooma/contracts/arena";
import { PlayFlowBoundary } from "../events/PlayFlowOpening";

const ArenaSportsForm = lazy(() =>
  import("./ArenaSportsForm").then((module) => ({ default: module.ArenaSportsForm })),
);

/** Opens "What do you do?" over the page it was started from. */
export function useArenaSports(
  enrollment: ArenaEnrollment | null,
  onSaved: (enrollment: ArenaEnrollment) => void,
) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return {
    choose: () => setOpen(true),
    // Outside the page element, whose own field styles would otherwise reach into the form.
    form:
      open && enrollment
        ? createPortal(
            <PlayFlowBoundary onExit={close} overlay>
              <ArenaSportsForm
                enrollment={enrollment}
                onClose={close}
                onSaved={(saved) => {
                  close();
                  onSaved(saved);
                }}
              />
            </PlayFlowBoundary>,
            document.body,
          )
        : null,
  };
}
