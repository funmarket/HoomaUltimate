/**
 * Whole percent of the rides that ended either way: completed against cancelled by the driver after a
 * passenger had been accepted. Unknown until one of the two has happened.
 */
export function completionRate(completed: number, cancelledByDriver: number): number | null {
  const ended = completed + cancelledByDriver;
  return ended === 0 ? null : Math.round((completed * 100) / ended);
}
