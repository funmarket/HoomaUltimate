/** 0:40, 12:05, 1:02:05. */
export function clockText(value: number): string {
  const two = (part: number) => String(part).padStart(2, "0");
  const minutes = Math.floor(value / 60);
  return minutes < 60
    ? `${minutes}:${two(value % 60)}`
    : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(value % 60)}`;
}

/** Seconds per kilometre over the whole kilometres; null before the first. */
export const averagePace = (splits: readonly number[]): number | null =>
  splits.length ? Math.round(splits.reduce((sum, value) => sum + value, 0) / splits.length) : null;

/** 5.01 km. Cut off, not rounded up: nobody has run what they have not. */
export const kilometres = (meters: number): string =>
  `${(Math.floor(meters / 10) / 100).toFixed(2)} km`;

/** 5:32 /km */
export const paceText = (secondsPerKm: number | null): string =>
  secondsPerKm === null ? "–" : `${clockText(Math.round(secondsPerKm))} /km`;
