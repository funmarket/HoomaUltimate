import { useEffect, useRef, useState } from "react";
import type { RidePrivateLocation } from "@hooma/contracts/rides";
import { createDeviceLocation } from "../../maps/device/create-device-location";
import {
  createDeviceLocationSession,
  type DeviceLocationSession,
} from "../../maps/device/device-location-session";
import type { DeviceLocationFailure } from "../../maps/device/device-location";

type PickMeUpCandidate = {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy: number;
};
type PickMeUpStatus = "idle" | "locating" | "candidate" | "failed";

/** The label stored for a current-device pickup. Reverse geocoding is not required. */
const CURRENT_LOCATION_LABEL = "Current location";

/** Plain-language copy for a failed device position: denied permission, timeout or unavailable. */
function pickMeUpFailure(code: DeviceLocationFailure): string {
  if (code === "PERMISSION_DENIED")
    return "Location permission was denied. Allow location for this site, then try again.";
  if (code === "TIMEOUT") return "Finding your location took too long. Try again in an open area.";
  return "Your current position is unavailable. Check device location settings, then try again.";
}

/** Pick Me Up: the device position, held as a candidate until the requester confirms it. */
export function usePickMeUp({
  editing,
  setPickupLocation,
  setPickupAreaLabel,
}: {
  readonly editing: boolean;
  readonly setPickupLocation: (location: RidePrivateLocation | null) => void;
  readonly setPickupAreaLabel: (label: string) => void;
}) {
  const [pickMeUpCandidate, setPickMeUpCandidate] = useState<PickMeUpCandidate | null>(null);
  const [pickMeUpStatus, setPickMeUpStatus] = useState<PickMeUpStatus>("idle");
  const [pickMeUpMessage, setPickMeUpMessage] = useState("");
  const pickMeUpAttempt = useRef(0);
  const pickMeUpDevice = useRef<{
    session: DeviceLocationSession;
    controller: AbortController;
    stopPermission: () => void;
  } | null>(null);
  function releasePickMeUpDevice() {
    const acquisition = pickMeUpDevice.current;
    pickMeUpDevice.current = null;
    if (!acquisition) return;
    acquisition.controller.abort();
    acquisition.stopPermission();
    acquisition.session.dispose();
  }
  useEffect(
    () => () => {
      pickMeUpAttempt.current += 1;
      releasePickMeUpDevice();
    },
    [],
  );
  /**
   * Reads the requester's current device position. Nothing is stored until the requester confirms it.
   * A new request starts without a point; an edit keeps the stored point until a replacement is confirmed.
   */
  async function locatePickMeUp() {
    const attempt = ++pickMeUpAttempt.current;
    releasePickMeUpDevice();
    if (!editing) {
      setPickupLocation(null);
      setPickupAreaLabel("");
    }
    setPickMeUpMessage("");
    setPickMeUpCandidate(null);
    setPickMeUpStatus("locating");
    // Acquire lazily on the explicit action; reuse the original Global GPS authority.
    const session = createDeviceLocationSession(createDeviceLocation());
    const controller = new AbortController();
    const acquisition = { session, controller, stopPermission: () => {} };
    pickMeUpDevice.current = acquisition;
    let previousPermission = session.getPermission();
    acquisition.stopPermission = session.subscribePermission(() => {
      const permission = session.getPermission();
      const revoked =
        permission === "DENIED" || (permission === "PROMPT" && previousPermission === "GRANTED");
      previousPermission = permission;
      if (!revoked || pickMeUpDevice.current !== acquisition) return;
      pickMeUpAttempt.current += 1;
      releasePickMeUpDevice();
      // Withdraw only the unconfirmed candidate; an edit's saved point remains domain-owned.
      setPickMeUpCandidate(null);
      setPickMeUpStatus("failed");
      setPickMeUpMessage(
        permission === "DENIED"
          ? pickMeUpFailure("PERMISSION_DENIED")
          : "Location permission changed. Allow location for this site, then try again.",
      );
    });
    const result = await session.acquire(
      {
        freshness: "FRESH_REQUIRED",
        highAccuracy: true,
        timeoutMs: 15_000,
        maximumAgeMs: 0,
      },
      controller.signal,
    );
    if (attempt !== pickMeUpAttempt.current || controller.signal.aborted) return;
    if (!result.ok) {
      releasePickMeUpDevice();
      setPickMeUpStatus("failed");
      setPickMeUpMessage(pickMeUpFailure(result.reason));
      return;
    }
    setPickMeUpCandidate({
      ...result.location.coordinates,
      accuracy: result.location.accuracyMeters,
    });
    setPickMeUpStatus("candidate");
  }
  /** Stores the confirmed device position as the same private point a manual pickup uses. */
  function confirmPickMeUp() {
    if (!pickMeUpCandidate) return;
    pickMeUpAttempt.current += 1;
    releasePickMeUpDevice();
    setPickupLocation({
      label: CURRENT_LOCATION_LABEL,
      latitude: pickMeUpCandidate.latitude,
      longitude: pickMeUpCandidate.longitude,
    });
    setPickupAreaLabel(CURRENT_LOCATION_LABEL);
    setPickMeUpCandidate(null);
    setPickMeUpStatus("idle");
  }
  /** Withdraws any acquisition and candidate, for a switch to another pickup mode. */
  function reset() {
    pickMeUpAttempt.current += 1;
    releasePickMeUpDevice();
    setPickMeUpCandidate(null);
    setPickMeUpStatus("idle");
    setPickMeUpMessage("");
  }

  return {
    candidate: pickMeUpCandidate,
    status: pickMeUpStatus,
    message: pickMeUpMessage,
    locate: locatePickMeUp,
    confirm: confirmPickMeUp,
    reset,
  };
}
