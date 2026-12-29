import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useCallback, useEffect, useRef, useState } from "react";
import { createDeviceLocation } from "../maps/device/create-device-location";
import {
  createDeviceLocationSession,
  type DeviceLocationSession,
} from "../maps/device/device-location-session";

/**
 * Where the person is while the games map is open. The phone remembers their permission; the
 * position stays on the device and is never stored or sent.
 */
export function useMapLocation() {
  const session = useRef<DeviceLocationSession | null>(null);
  const [location, setLocation] = useState<GeographicCoordinates | null>(null);
  const [off, setOff] = useState(false);

  const read = useCallback(async () => {
    const current = session.current;
    if (!current) return null;
    const result = await current.acquire({
      freshness: "RECENT_ALLOWED",
      maximumAgeMs: 60_000,
      timeoutMs: 10_000,
      highAccuracy: false,
    });
    if (session.current !== current) return null;
    if (result.ok) {
      setLocation(result.location.coordinates);
      setOff(false);
    }
    return result;
  }, []);

  useEffect(() => {
    const current = createDeviceLocationSession(createDeviceLocation());
    session.current = current;
    void read();
    return () => {
      session.current = null;
      current.dispose();
    };
  }, [read]);

  /** The person asked, so a failure is said out loud. */
  const locate = useCallback(async () => {
    setOff(false);
    const result = await read();
    if (result && !result.ok) setOff(true);
  }, [read]);

  return { location, off, locate };
}
