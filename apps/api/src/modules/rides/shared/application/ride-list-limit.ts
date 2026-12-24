const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 100;

/** The one page-size rule for Ride lists. */
export function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined) return DEFAULT_LIST_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIST_LIMIT);
}
