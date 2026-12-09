import React, { useEffect, useRef, useState } from "react";
import { createBrowserDeviceLocation } from "./browser-device-location";
import { createDeviceLocationSession, type DeviceLocationSession } from "./device-location-session";
import type { DeviceLocationFailure } from "./device-location";
import { useDeviceLocationPermission } from "./useDeviceLocationPermission";

/** Optional OS permission during profile creation; no account preference or coordinate persistence. */
export function DeviceLocationPermissionControl() {
  const device = useRef<DeviceLocationSession | null>(null);
  const request = useRef<AbortController | null>(null);
  const [observedSession, setObservedSession] = useState<DeviceLocationSession | null>(null);
  const permission = useDeviceLocationPermission(observedSession);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<DeviceLocationFailure | null>(null);

  function session() {
    device.current ??= createDeviceLocationSession(createBrowserDeviceLocation());
    return device.current;
  }

  useEffect(() => {
    const current = session();
    setObservedSession(current);
    if (!request.current) setPending(false);
    return () => {
      request.current?.abort();
      request.current = null;
      current.dispose();
      device.current = null;
    };
  }, []);

  async function allowLocation() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailure(null);
    const result = await session().acquire(
      { freshness: "RECENT_ALLOWED", maximumAgeMs: 60_000, timeoutMs: 10_000, highAccuracy: false },
      controller.signal,
    );
    if (request.current !== controller || controller.signal.aborted) return;
    request.current = null;
    setPending(false);
    // The browser requires a one-shot acquisition to request permission. Its point is never emitted.
    if (!result.ok && result.reason !== "CANCELLED") setFailure(result.reason);
  }

  const message =
    permission === "GRANTED"
      ? "Device location is allowed. Nearby features request a position only when you use them."
      : permission === "DENIED"
        ? "Location is blocked. You can allow it in your browser or device settings, or continue without it."
        : permission === "UNAVAILABLE" || failure === "UNSUPPORTED"
          ? "Device location is unavailable here. You can still create your account."
          : failure
            ? "Location could not be checked. Try again, or continue without it."
            : "Allow location for nearby features when you choose to use them. This step does not save or share your position.";

  return (
    <div role="group" aria-label="Device location (optional)">
      <p>
        <strong>Device location (optional)</strong>
      </p>
      <p role="status">{message}</p>
      {permission !== "GRANTED" && permission !== "UNAVAILABLE" ? (
        <button
          className="hooma-outline-control hooma-action"
          type="button"
          disabled={pending}
          onClick={() => void allowLocation()}
        >
          {pending ? "Checking location…" : "Allow device location"}
        </button>
      ) : null}
    </div>
  );
}
