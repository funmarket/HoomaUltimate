import { useHoomaTranslation } from "@hooma/ui";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { useEffect, type ComponentProps, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { PlayFlowOpening } from "../events/PlayFlowOpening";
import { PlayStepFlow } from "../events/PlayStepFlow";
import { canPopAppHistory } from "../navigation/back-history";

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
  const navigate = useNavigate();
  const leaveRideFlow = () =>
    canPopAppHistory(window.history.state?.idx)
      ? navigate(-1)
      : navigate("/rides", { replace: true });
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
