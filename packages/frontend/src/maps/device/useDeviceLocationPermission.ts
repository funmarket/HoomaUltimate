import { useSyncExternalStore } from "react";
import type { DeviceLocationSession } from "./device-location-session.js";
import type { LocationPermissionState } from "./device-location.js";

const subscribeUnavailable = () => () => {};
const getServerPermission = (): LocationPermissionState => "UNKNOWN";

/** Observe permission in a mounted screen without exposing precise coordinates or starting GPS. */
export function useDeviceLocationPermission(session: DeviceLocationSession | null) {
  return useSyncExternalStore(
    session?.subscribePermission ?? subscribeUnavailable,
    session?.getPermission ?? getServerPermission,
    getServerPermission,
  );
}
