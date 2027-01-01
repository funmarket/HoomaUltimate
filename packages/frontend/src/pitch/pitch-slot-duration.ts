/** Owner changes a rental slot in 30-minute units; never rewrite a stored legacy value on load. */
export function adjustPitchSlotDuration(value: number, direction: -1 | 1): number {
  const stepped =
    direction === 1 ? Math.floor(value / 30) * 30 + 30 : Math.ceil(value / 30) * 30 - 30;
  return Math.max(30, Math.min(1440, stepped));
}
