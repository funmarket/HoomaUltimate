import type { ReactNode } from "react";
import { HoomaBackButton } from "@hooma/ui/shell";
import { useFlowScreen } from "../events/use-flow-screen";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import "../events/play-steps.css";

/** One plain screen of a training: a way back, a message and its actions. */
export function TrainingScreen({
  open,
  onClose,
  title,
  children,
  actions,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly children: ReactNode;
  readonly actions: ReactNode;
}) {
  useDismissibleLayer(onClose, open);
  useFlowScreen(open);
  return (
    <div className="play-steps">
      <div className="play-steps__top">
        <HoomaBackButton label="Back" onClick={onClose} />
      </div>
      <div className="play-steps__body">
        <section className="play-step training-message">
          <h1>{title}</h1>
          {children}
        </section>
      </div>
      <div className="play-steps__foot">{actions}</div>
    </div>
  );
}
