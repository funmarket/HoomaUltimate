import { useEffect, useRef, useState } from "react";
import { startFollowing } from "../maps/device/follow-device-location";
import type { OutdoorRun } from "./run-session";
import { addFix, breakTrack, type Fix } from "./run-track";

/** SEARCHING: no usable position just now. OFF: refused or not possible on this phone. */
export type RunSignal = "SEARCHING" | "ON" | "OFF";

const GAP_AFTER_MS = 10_000;
const WORST_ACCURACY_METERS = 30;

/** Adds the phone's positions to the run while `active`. */
export function useRunFollowing(
  active: boolean,
  onChange: (change: (run: OutdoorRun) => OutdoorRun) => void,
): { signal: RunSignal; here: Fix | null } {
  const [signal, setSignal] = useState<RunSignal>("SEARCHING");
  const [here, setHere] = useState<Fix | null>(null);
  const change = useRef(onChange);
  change.current = onChange;
  useEffect(() => {
    if (!active) return;
    let heardAt: number | null = null;
    const lost = () => {
      setSignal("SEARCHING");
      change.current((run) => ({ ...run, track: breakTrack(run.track, "GAP") }));
    };
    setSignal("SEARCHING");
    return startFollowing(
      { maximumAccuracyMeters: WORST_ACCURACY_METERS, gapAfterMs: GAP_AFTER_MS },
      {
        onFix: ({ coordinates, accuracyMeters, acquiredAt }) => {
          // A phone that slept can bring a new position before the timer that reports the gap.
          if (heardAt !== null && acquiredAt - heardAt > GAP_AFTER_MS) lost();
          heardAt = acquiredAt;
          const fix = { ...coordinates, accuracyMeters, at: acquiredAt };
          setHere(fix);
          setSignal("ON");
          change.current((run) => ({ ...run, track: addFix(run.track, fix) }));
        },
        onGap: lost,
        onResume: () => undefined,
        onFailure: (reason) =>
          setSignal(
            reason === "PERMISSION_DENIED" || reason === "UNSUPPORTED" ? "OFF" : "SEARCHING",
          ),
      },
    );
  }, [active]);
  return { signal, here };
}
