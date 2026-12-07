import { useSyncExternalStore } from "react";
import type { DeviceLocationSession } from "./device-location-session.js";
import type { LocationPermissionState } from "./device-location.js";

const getServerPermission = (): LocationPermissionState => "UNKNOWN";

/** Observe permission in a mounted screen without exposing precise coordinates or starting GPS. */
export function useDeviceLocationPermission(session: DeviceLocationSession) {
  return useSyncExternalStore(
    session.subscribePermission,
    session.getPermission,
    getServerPermission,
  );
}
