const MAX_TIMEOUT_MS = 2_147_000_000;

export function nextRideDiscoveryRefreshDelay(
  timestamps: readonly string[],
  now = Date.now(),
): number | null {
  let earliest: number | null = null;
  for (const timestamp of timestamps) {
    const parsed = Date.parse(timestamp);
    if (!Number.isFinite(parsed)) continue;
    const delay = Math.max(1_000, parsed - now);
    if (earliest === null || delay < earliest) earliest = delay;
  }
  return earliest === null ? null : Math.min(earliest, MAX_TIMEOUT_MS);
}
