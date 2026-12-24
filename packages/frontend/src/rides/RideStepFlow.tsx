import { useHoomaTranslation } from "@hooma/ui";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { useEffect, type ComponentProps, type FormEvent } from "react";
import { PlayFlowOpening } from "../events/PlayFlowOpening";
import { PlayStepFlow } from "../events/PlayStepFlow";
import { canPopAppHistory } from "../navigation/back-history";
import "./ride-step-flow.css";

function leaveRideFlow() {
  if (canPopAppHistory(window.history.state?.idx)) window.history.back();
  else window.location.assign("/rides");
}

/** A Ride form asked one screen at a time, in the same frame as Create Match. */
export function RideStepFlow({
  label,
  onSubmit,
  ...flow
}: Omit<ComponentProps<typeof PlayStepFlow>, "onExit" | "overlay"> & {
  readonly label: string;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { ready, unavailable, language } = useHoomaTranslation("play");
  // The step frame's words belong to Play, so a Ride page has to ask for them.
  useEffect(() => {
    void prepareInterfaceOverlay("play", language).catch(() => undefined);
  }, [language]);
  if (!ready)
    return (
      <div className="hooma-lane--content">
        <PlayFlowOpening onExit={leaveRideFlow} failed={unavailable} />
      </div>
    );
  return (
    <div className="hooma-lane--content">
      <form className="play-form ride-flow" aria-label={label} onSubmit={onSubmit}>
        <PlayStepFlow {...flow} onExit={leaveRideFlow} />
      </form>
    </div>
  );
}
