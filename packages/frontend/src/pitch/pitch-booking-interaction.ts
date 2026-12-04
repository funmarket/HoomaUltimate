import { HoomaApiError } from "../http";

export function pitchBookingInteractionContext(
  params: URLSearchParams,
  searchActive: boolean,
  filterQuery: string,
): string {
  return JSON.stringify([
    searchActive,
    filterQuery,
    params.get("rebookResourceId"),
    params.get("rebookPreferredStart"),
    params.get("bookResource"),
    params.get("bookStartsAt"),
    params.get("calendarIntent"),
    params.get("bookEndsAt"),
    params.get("bookDurationMinutes"),
    params.get("bookTimeZone"),
    params.get("bookPaymentMethod"),
  ]);
}

// Validation, conflicts and authorization errors are definite rejections. Keep the
// original key for transport failures, timeouts, or a server-side uncertain outcome.
export function isDefinitePitchBookingRejection(reason: unknown): boolean {
  return (
    reason instanceof HoomaApiError &&
    reason.status >= 400 &&
    reason.status < 500 &&
    ![408, 429].includes(reason.status)
  );
}
