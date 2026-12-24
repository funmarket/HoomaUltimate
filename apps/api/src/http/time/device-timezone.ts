import { AsyncLocalStorage } from "node:async_hooks";
import { canonicalTimeZone } from "@hooma/domain/time";
import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error.js";

const deviceZone = new AsyncLocalStorage<string | undefined>();
export const requestDeviceTimeZone = () => deviceZone.getStore();

/** Carries the existing shared frontend detector's result; never trusts a device clock. */
export const deviceTimeZoneMiddleware: RequestHandler = (request, _response, next) => {
  const value = request.get("X-Hooma-Time-Zone");
  let zone: string | undefined;
  if (value !== undefined) {
    try {
      if (!value || value.length > 100) throw new Error("Invalid zone");
      zone = canonicalTimeZone(value);
    } catch {
      next(new AppError(400, "DEVICE_TIME_ZONE_INVALID", "Device time zone is invalid"));
      return;
    }
  }
  deviceZone.run(zone, next);
};
