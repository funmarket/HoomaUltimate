const HOUR = 60 * 60_000;
const LONGEST = 3 * HOUR;
const AFTER_BOTH_FINISHED = 10 * 60_000;
const AFTER_ONE_FINISHED = 30 * 60_000;

/** When voting on a live challenge ends; null until both athletes have said they are live. */
export function voteClosesAt(
  streams: readonly { readonly liveAt: Date | null; readonly finishedAt: Date | null }[],
): Date | null {
  const live = streams.flatMap(({ liveAt }) => (liveAt ? [liveAt.getTime()] : []));
  if (live.length < 2) return null;
  const finished = streams.flatMap(({ finishedAt }) => (finishedAt ? [finishedAt.getTime()] : []));
  const latest = Math.max(...live) + LONGEST;
  if (!finished.length) return new Date(latest);
  const wait = finished.length === 2 ? AFTER_BOTH_FINISHED : AFTER_ONE_FINISHED;
  return new Date(Math.min(latest, Math.max(...finished) + wait));
}
