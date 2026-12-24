import {
  readDevicePosition,
  toPositionOptions,
  type DeviceLocation,
  type DeviceLocationAdapter,
  type DeviceLocationResult,
  type LocationAcquisitionOptions,
  type LocationPermissionState,
} from "./device-location.js";

type ResolveLocation = (result: DeviceLocationResult) => void;

type Acquisition = {
  readonly generation: number;
  readonly callers: Set<ResolveLocation>;
};

type SessionFix = {
  readonly location: DeviceLocation;
  readonly highAccuracy: boolean;
  readonly generation: number;
};

const cancelled = { ok: false, reason: "CANCELLED" } as const;
const denied = { ok: false, reason: "PERMISSION_DENIED" } as const;

export interface DeviceLocationSession {
  /** Abort this caller's signal when its selection changes or its screen unmounts. */
  acquire(options: LocationAcquisitionOptions, signal?: AbortSignal): Promise<DeviceLocationResult>;
  getPermission(): LocationPermissionState;
  subscribePermission(listener: () => void): () => void;
  dispose(): void;
}

/** Owns the lifetime of a client session. Dispose when that session ends. */
export function createDeviceLocationSession(
  adapter: DeviceLocationAdapter,
  now: () => number = Date.now,
): DeviceLocationSession {
  const inFlight = new Map<string, Acquisition>();
  const permissionListeners = new Set<() => void>();
  let permission: LocationPermissionState = "UNKNOWN";
  let observedPermission: LocationPermissionState = "UNKNOWN";
  let cached: SessionFix | undefined;
  let generation = 0;
  let locationEpoch = 0;
  let stopObserving: (() => void) | undefined;
  let disposed = false;

  function finish(key: string, acquisition: Acquisition, result: DeviceLocationResult) {
    if (inFlight.get(key) !== acquisition) return;
    inFlight.delete(key);
    for (const resolve of acquisition.callers) resolve(result);
  }

  function clearLocations(result: DeviceLocationResult) {
    locationEpoch++;
    cached = undefined;
    for (const [key, acquisition] of inFlight) finish(key, acquisition, result);
  }

  function setPermission(next: LocationPermissionState) {
    if (disposed) return;
    if (next === "DENIED") clearLocations(denied);
    if (next === "PROMPT" && permission === "GRANTED") clearLocations(cancelled);
    if (next === permission) return;
    permission = next;
    for (const listener of permissionListeners) listener();
  }

  function ensurePermissionObserver() {
    if (stopObserving || disposed) return;
    stopObserving = () => {};
    const unsubscribe = adapter.observePermission((state) => {
      if (disposed) return;
      observedPermission = state;
      setPermission(state);
    });
    if (disposed) unsubscribe();
    else stopObserving = unsubscribe;
  }

  function deliver(result: DeviceLocationResult, epoch: number, signal?: AbortSignal) {
    if (signal?.aborted || disposed) return cancelled;
    if (result.ok && epoch !== locationEpoch) return permission === "DENIED" ? denied : cancelled;
    return result;
  }

  return {
    async acquire(options, signal) {
      if (disposed || signal?.aborted) return cancelled;
      const browserOptions = toPositionOptions(options);
      if (!browserOptions) return { ok: false, reason: "INVALID_OPTIONS" };
      ensurePermissionObserver();
      if (disposed || signal?.aborted) return cancelled;

      const epoch = locationEpoch;
      const startedAt = now();
      const { maximumAge, enableHighAccuracy, timeout } = browserOptions;
      const accuracyLimit = options.maximumAccuracyMeters ?? Infinity;
      if (
        permission === "GRANTED" &&
        observedPermission === "GRANTED" &&
        cached &&
        maximumAge > 0 &&
        cached.location.acquiredAt <= startedAt &&
        startedAt - cached.location.acquiredAt <= maximumAge &&
        (!enableHighAccuracy || cached.highAccuracy) &&
        cached.location.accuracyMeters <= accuracyLimit
      ) {
        const location = cached.location;
        await Promise.resolve();
        return deliver({ ok: true, location }, epoch, signal);
      }

      const key = JSON.stringify([maximumAge, enableHighAccuracy, timeout, accuracyLimit]);
      const existing = inFlight.get(key);
      const acquisition = existing ?? {
        callers: new Set<ResolveLocation>(),
        generation: ++generation,
      };
      const pending = new Promise<DeviceLocationResult>((resolve) => {
        function onResult(result: DeviceLocationResult) {
          signal?.removeEventListener("abort", onAbort);
          acquisition.callers.delete(onResult);
          resolve(result);
        }
        function onAbort() {
          onResult(cancelled);
          if (acquisition.callers.size === 0 && inFlight.get(key) === acquisition) {
            inFlight.delete(key);
          }
        }
        acquisition.callers.add(onResult);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
      if (!existing) {
        inFlight.set(key, acquisition);
        adapter.acquire(
          browserOptions,
          (position) => {
            if (inFlight.get(key) !== acquisition) return;
            const receivedAt = now();
            const result = readDevicePosition(
              position,
              receivedAt,
              maximumAge === 0 ? startedAt : receivedAt - maximumAge,
              accuracyLimit,
            );
            if (
              result.ok &&
              (!cached ||
                (acquisition.generation > cached.generation &&
                  result.location.acquiredAt >= cached.location.acquiredAt))
            ) {
              cached = {
                location: result.location,
                highAccuracy: enableHighAccuracy,
                generation: acquisition.generation,
              };
            }
            finish(key, acquisition, result);
            setPermission("GRANTED");
          },
          (reason) => {
            if (inFlight.get(key) !== acquisition) return;
            if (reason === "PERMISSION_DENIED") setPermission("DENIED");
            else finish(key, acquisition, { ok: false, reason });
          },
        );
      }
      const result = deliver(await pending, epoch, signal);
      // A shared acquisition may have captured the fix before this caller joined.
      if (result.ok && maximumAge === 0 && result.location.acquiredAt < startedAt) {
        return { ok: false, reason: "STALE_POSITION" };
      }
      return result;
    },

    getPermission: () => permission,

    subscribePermission(listener) {
      if (disposed) return () => {};
      permissionListeners.add(listener);
      ensurePermissionObserver();
      return () => permissionListeners.delete(listener);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      clearLocations(cancelled);
      stopObserving?.();
      stopObserving = undefined;
      permission = "UNKNOWN";
      permissionListeners.clear();
    },
  };
}
