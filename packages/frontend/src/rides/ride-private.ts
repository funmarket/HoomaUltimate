import { HoomaApiError } from "../http";
import type { createRideApi } from "./api";
import { errorMessage } from "./ride-view-model";

function expected(reason: unknown, status: number, code: string): boolean {
  return reason instanceof HoomaApiError && reason.status === status && reason.code === code;
}

export function isExpectedMeetingPointMiss(reason: unknown): boolean {
  return (
    expected(reason, 401, "AUTH_REQUIRED") || expected(reason, 403, "RIDE_MEETING_POINT_FORBIDDEN")
  );
}

async function read<T>(
  result: Promise<T>,
  status: number,
  code: string,
  fallback: string,
  protectedRead = true,
) {
  try {
    return { value: await result, confirmed: true, signedOut: false, error: "" };
  } catch (reason) {
    const signedOut = protectedRead && expected(reason, 401, "AUTH_REQUIRED");
    const absent = expected(reason, status, code);
    return {
      value: null,
      confirmed: absent,
      // A confirmed signed-out session (401 AUTH_REQUIRED on a protected read), not a failed read.
      signedOut,
      error: absent || signedOut ? "" : errorMessage(reason, fallback),
    };
  }
}

export async function readOfferDetail(api: ReturnType<typeof createRideApi>, id: string) {
  const [publicRead, ownerRead, historyRead, participationRead, originRead] = await Promise.all([
    read(api.getOffer(id), 404, "RIDE_OFFER_NOT_FOUND", "Unable to load this Ride", false),
    read(api.manageOffer(id), 403, "RIDE_OFFER_MANAGE_FORBIDDEN", "Unable to load driver controls"),
    read(
      api.getAuthorizedOfferHistory(id),
      404,
      "RIDE_OFFER_NOT_FOUND",
      "Unable to load Ride history",
    ),
    read(
      api.getMyParticipation(id),
      404,
      "RIDE_PARTICIPATION_NOT_FOUND",
      "Unable to load seat requests",
    ),
    read(
      api.getPrivateOfferOrigin(id),
      403,
      "RIDE_PRIVATE_LOCATION_FORBIDDEN",
      "Unable to load private origin",
    ),
  ]);
  return { publicRead, ownerRead, historyRead, participationRead, originRead };
}
