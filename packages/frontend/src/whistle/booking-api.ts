import { whistleSendPayload, type WhistleDraft } from "@hooma/contracts/whistle";
import { request, type HoomaTransport } from "../api";
import type { WhistleList, WhistleListItem } from "../api";
import { whistleListPath } from "./history";

export function listBookingWhistles(transport: HoomaTransport, bookingId: string, cursor?: string) {
  return request<WhistleList>(
    transport,
    whistleListPath(
      `/api/v1/whistles/contexts/VENUE_BOOKING/${encodeURIComponent(bookingId)}`,
      cursor,
    ),
  );
}

export function sendBookingWhistle(
  transport: HoomaTransport,
  bookingId: string,
  body: WhistleDraft,
) {
  return request<{ whistle: WhistleListItem; remainingToday: number; resetsAt: string }>(
    transport,
    `/api/v1/whistles/contexts/VENUE_BOOKING/${encodeURIComponent(bookingId)}`,
    { method: "POST", body: JSON.stringify(whistleSendPayload(body)) },
  );
}
