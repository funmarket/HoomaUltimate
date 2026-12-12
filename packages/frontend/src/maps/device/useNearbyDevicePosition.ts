import { useCallback, useEffect, useRef, useState } from "react";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { createDeviceLocation } from "./create-device-location";
import { createDeviceLocationSession } from "./device-location-session";

/**
 * One explicit, user-triggered fresh device position for a nearby search. Nothing is watched or
 * persisted; the position lives only in this state until cleared or the page unmounts.
 *
 * With `locateWhenGranted`, the permission is only observed on mount; one position is read when the
 * browser already reports it as granted, so the OS prompt is never raised without a user action.
 */
export function useNearbyDevicePosition(
  failureHint: string,
  options: { readonly locateWhenGranted?: boolean } = {},
) {
  const [point, setPoint] = useState<GeographicCoordinates | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const dismissed = useRef(false);

  useEffect(() => () => request.current?.abort(), []);

  const locate = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const session = createDeviceLocationSession(createDeviceLocation());
    setError("");
    setPending(true);
    try {
      const result = await session.acquire(
        { freshness: "FRESH_REQUIRED", maximumAgeMs: 0, timeoutMs: 10_000, highAccuracy: true },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (result.ok) setPoint(result.location.coordinates);
      else setError(`Unable to get your location. ${failureHint}`);
    } catch {
      if (!controller.signal.aborted) setError(`Unable to get your location. ${failureHint}`);
    } finally {
      session.dispose();
      if (!controller.signal.aborted) {
        setPending(false);
        request.current = null;
      }
    }
  }, [failureHint]);

  const locateWhenGranted = options.locateWhenGranted ?? false;
  useEffect(() => {
    if (!locateWhenGranted) return;
    let done = false;
    const stop = createDeviceLocation().observePermission((state) => {
      if (done || dismissed.current || state !== "GRANTED") return;
      done = true;
      void locate();
    });
    return () => {
      done = true;
      stop();
    };
  }, [locate, locateWhenGranted]);

  const clear = useCallback(() => {
    dismissed.current = true;
    request.current?.abort();
    request.current = null;
    setPending(false);
    setError("");
    setPoint(null);
  }, []);

  return { point, pending, error, locate, clear };
}
