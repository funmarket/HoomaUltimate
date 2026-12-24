import {
  isGeographicCoordinates,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";

export type LocationPermissionState = "UNKNOWN" | "PROMPT" | "GRANTED" | "DENIED" | "UNAVAILABLE";

export type DeviceLocation = {
  readonly coordinates: GeographicCoordinates;
  readonly accuracyMeters: number;
  readonly acquiredAt: number;
};

export type LocationAcquisitionOptions = {
  readonly freshness: "RECENT_ALLOWED" | "FRESH_REQUIRED";
  readonly timeoutMs: number;
  readonly maximumAgeMs: number;
  readonly highAccuracy: boolean;
  readonly maximumAccuracyMeters?: number;
};

export type DeviceLocationAdapterFailure =
  "PERMISSION_DENIED" | "UNAVAILABLE" | "TIMEOUT" | "UNSUPPORTED";

export type DeviceLocationFailure =
  | DeviceLocationAdapterFailure
  | "CANCELLED"
  | "INVALID_OPTIONS"
  | "INVALID_POSITION"
  | "STALE_POSITION"
  | "LOW_ACCURACY";

export type DeviceLocationResult =
  | { readonly ok: true; readonly location: DeviceLocation }
  | { readonly ok: false; readonly reason: DeviceLocationFailure };

export type DevicePosition = {
  readonly coords: GeographicCoordinates & { readonly accuracy: number };
  readonly timestamp: number;
};

export interface DeviceLocationAdapter {
  acquire(
    options: Required<PositionOptions>,
    onPosition: (position: DevicePosition) => void,
    onFailure: (reason: DeviceLocationAdapterFailure) => void,
  ): void;
  /** Keeps delivering positions until the returned function is called. */
  follow(
    options: Required<PositionOptions>,
    onPosition: (position: DevicePosition) => void,
    onFailure: (reason: DeviceLocationAdapterFailure) => void,
  ): () => void;
  observePermission(listener: (state: LocationPermissionState) => void): () => void;
}

export function toPositionOptions(
  options: LocationAcquisitionOptions,
): Required<PositionOptions> | null {
  // The browser receives unsigned 32-bit millisecond values.
  if (
    !Number.isInteger(options.timeoutMs) ||
    options.timeoutMs < 0 ||
    options.timeoutMs > 0xffffffff ||
    !Number.isInteger(options.maximumAgeMs) ||
    options.maximumAgeMs < 0 ||
    options.maximumAgeMs > 0xffffffff ||
    (options.maximumAccuracyMeters !== undefined &&
      (!Number.isFinite(options.maximumAccuracyMeters) || options.maximumAccuracyMeters < 0))
  ) {
    return null;
  }
  return {
    enableHighAccuracy: options.highAccuracy,
    timeout: options.timeoutMs,
    maximumAge: options.freshness === "FRESH_REQUIRED" ? 0 : options.maximumAgeMs,
  };
}

export function readDevicePosition(
  { coords, timestamp }: DevicePosition,
  receivedAt: number,
  minimumTimestamp: number,
  maximumAccuracyMeters: number,
): DeviceLocationResult {
  if (
    !isGeographicCoordinates(coords) ||
    !Number.isFinite(coords.accuracy) ||
    coords.accuracy < 0 ||
    !Number.isFinite(timestamp) ||
    timestamp < 0 ||
    timestamp > receivedAt
  ) {
    return { ok: false, reason: "INVALID_POSITION" };
  }
  if (timestamp < minimumTimestamp) return { ok: false, reason: "STALE_POSITION" };
  if (coords.accuracy > maximumAccuracyMeters) return { ok: false, reason: "LOW_ACCURACY" };
  return {
    ok: true,
    location: Object.freeze({
      coordinates: Object.freeze({ latitude: coords.latitude, longitude: coords.longitude }),
      accuracyMeters: coords.accuracy,
      acquiredAt: timestamp,
    }),
  };
}
