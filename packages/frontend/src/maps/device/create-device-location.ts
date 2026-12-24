import type { DeviceLocationAdapter } from "./device-location.js";
import { createBrowserDeviceLocation } from "./browser-device-location.js";
import {
  createTelegramDeviceLocation,
  readTelegramLocationHost,
} from "./telegram-device-location.js";

/**
 * The one place that chooses how this runtime obtains a device position. Telegram's LocationManager
 * is used when HOOMA is launched inside a Telegram client that provides it; otherwise the browser
 * adapter. Both feed the same session, so permission, freshness and accuracy rules are shared.
 */
export function createDeviceLocation(): DeviceLocationAdapter {
  const telegram = readTelegramLocationHost();
  return telegram ? createTelegramDeviceLocation(telegram) : createBrowserDeviceLocation();
}
