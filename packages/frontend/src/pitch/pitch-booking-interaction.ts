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
    params.get("bookPaymentMethod"),
  ]);
}
