import { createDeviceLocation } from "./create-device-location.js";
import {
  readDevicePosition,
  toPositionOptions,
  type DeviceLocation,
  type DeviceLocationAdapter,
  type DeviceLocationFailure,
} from "./device-location.js";

export type FollowingOptions = {
  /** Fixes less accurate than this are dropped. */
  readonly maximumAccuracyMeters: number;
  /** Silence this long after an accepted fix is reported as a gap. */
  readonly gapAfterMs: number;
};

export type FollowingHandlers = {
  readonly onFix: (location: DeviceLocation) => void;
  /** `sinceMs` is when the last accepted fix was taken. */
  readonly onGap: (sinceMs: number) => void;
  /** Called before `onFix` for the first fix after a gap. */
  readonly onResume: (location: DeviceLocation) => void;
  /** A refusal ends following; other failures are reported while it keeps trying. */
  readonly onFailure: (reason: DeviceLocationFailure) => void;
};

/**
 * Follows the device while the app is open on screen: there is no background tracking. The caller
 * owns smoothing, distance, pauses and storage. Returns a stop function that is safe to repeat.
 */
export function startFollowing(
  { maximumAccuracyMeters, gapAfterMs }: FollowingOptions,
  handlers: FollowingHandlers,
  adapter: DeviceLocationAdapter = createDeviceLocation(),
): () => void {
  const options = toPositionOptions({
    freshness: "FRESH_REQUIRED",
    highAccuracy: true,
    maximumAgeMs: 0,
    timeoutMs: gapAfterMs,
    maximumAccuracyMeters,
  });
  if (!options) {
    handlers.onFailure("INVALID_OPTIONS");
    return () => {};
  }

  const startedAt = Date.now();
  let stopped = false;
  let lastAt: number | undefined;
  let inGap = false;
  let gapTimer: ReturnType<typeof setTimeout> | undefined;
  const watch: { release?: () => void } = {};

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(gapTimer);
    watch.release?.();
  }

  watch.release = adapter.follow(
    options,
    (position) => {
      if (stopped) return;
      const result = readDevicePosition(position, Date.now(), startedAt, maximumAccuracyMeters);
      if (!result.ok || (lastAt !== undefined && result.location.acquiredAt <= lastAt)) return;
      const { location } = result;
      // A page that slept can deliver a fix before its gap timer has had a chance to run.
      if (!inGap && lastAt !== undefined && location.acquiredAt - lastAt > gapAfterMs) {
        inGap = true;
        handlers.onGap(lastAt);
      }
      lastAt = location.acquiredAt;
      clearTimeout(gapTimer);
      gapTimer = setTimeout(() => {
        inGap = true;
        handlers.onGap(location.acquiredAt);
      }, gapAfterMs);
      if (inGap) {
        inGap = false;
        handlers.onResume(location);
      }
      handlers.onFix(location);
    },
    (reason) => {
      if (stopped) return;
      handlers.onFailure(reason);
      if (reason === "PERMISSION_DENIED" || reason === "UNSUPPORTED") stop();
    },
  );
  // A refusal can arrive before follow() has returned its release function.
  if (stopped) watch.release();
  return stop;
}
