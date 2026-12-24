import { geographicDistanceKm } from "@hooma/contracts/geolocation/coordinates";

/** One position from the phone. `at` is when it was measured, in epoch milliseconds. */
export type Fix = {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyMeters: number;
  readonly at: number;
};

/**
 * What a run has covered so far. It is plain data, so it can be stored and read back as it is, and
 * it never leaves the phone: only the totals are sent.
 */
export type Track = {
  /** The route. A new segment begins after a pause or a lost signal; the last one may be empty. */
  readonly segments: readonly (readonly Fix[])[];
  readonly distanceMeters: number;
  /** Seconds taken for each whole kilometre. */
  readonly splitSeconds: readonly number[];
  /** Time between the counted positions, without pauses and gaps. */
  readonly movingMs: number;
  /** How often a part of the route went missing. A pause is not a gap. */
  readonly gaps: number;
  /** Positions impossibly far from the route, kept until the next ones say which is right. */
  readonly doubt: readonly Fix[];
};

const WORST_ACCURACY_METERS = 30;
const LEAST_MOVE_METERS = 5;
const FASTEST_METERS_PER_SECOND = 12;
/** So many positions agreeing with each other outweigh the last one on the route. */
const AGREEING_FIXES = 3;
const KILOMETRE = 1_000;
const MOST_SPLITS = 100;
const PACE_METERS = 200;
const LEAST_PACE_METERS = 50;

const metersBetween = (from: Fix, to: Fix) => geographicDistanceKm(from, to) * 1_000;
const tooFast = (from: Fix, to: Fix) =>
  metersBetween(from, to) > (FASTEST_METERS_PER_SECOND * (to.at - from.at)) / 1_000;

export const emptyTrack = (): Track => ({
  segments: [],
  distanceMeters: 0,
  splitSeconds: [],
  movingMs: 0,
  gaps: 0,
  doubt: [],
});

export function breakTrack(track: Track, reason: "PAUSE" | "GAP"): Track {
  if (!track.segments.at(-1)?.length) return track;
  return {
    ...track,
    segments: [...track.segments, []],
    gaps: track.gaps + (reason === "GAP" ? 1 : 0),
    doubt: [],
  };
}

export function addFix(track: Track, fix: Fix): Track {
  if (fix.accuracyMeters > WORST_ACCURACY_METERS) return track;
  const segment = track.segments.at(-1) ?? [];
  const last = segment.at(-1);
  if (!last) return append(track, fix);
  if (fix.at <= (track.doubt.at(-1) ?? last).at) return track;
  if (tooFast(last, fix)) return addDoubt(track, fix);
  const meters = metersBetween(last, fix);
  if (meters < Math.max(LEAST_MOVE_METERS, fix.accuracyMeters)) {
    return track.doubt.length ? { ...track, doubt: [] } : track;
  }
  const next = append(track, fix);
  const distanceMeters = track.distanceMeters + meters;
  const movingMs = track.movingMs + fix.at - last.at;
  const splitSeconds = [...track.splitSeconds];
  let counted = splitSeconds.reduce((total, seconds) => total + seconds, 0);
  while (
    splitSeconds.length < MOST_SPLITS &&
    distanceMeters >= (splitSeconds.length + 1) * KILOMETRE
  ) {
    const beyond = (distanceMeters - (splitSeconds.length + 1) * KILOMETRE) / meters;
    const reached = Math.round((movingMs - beyond * (fix.at - last.at)) / 1_000);
    splitSeconds.push(reached - counted);
    counted = reached;
  }
  return { ...next, distanceMeters, movingMs, splitSeconds };
}

/** Seconds per kilometre over the last 200 metres; null until there is enough to tell. */
export function paceSeconds({ segments }: Track): number | null {
  let meters = 0;
  let ms = 0;
  for (let s = segments.length - 1; s >= 0 && meters < PACE_METERS; s -= 1) {
    const segment = segments[s]!;
    for (let i = segment.length - 1; i > 0 && meters < PACE_METERS; i -= 1) {
      meters += metersBetween(segment[i - 1]!, segment[i]!);
      ms += segment[i]!.at - segment[i - 1]!.at;
    }
  }
  return meters < LEAST_PACE_METERS ? null : ms / meters;
}

function append(track: Track, fix: Fix): Track {
  const segment = track.segments.at(-1) ?? [];
  return { ...track, segments: [...track.segments.slice(0, -1), [...segment, fix]], doubt: [] };
}

function addDoubt(track: Track, fix: Fix): Track {
  const before = track.doubt.at(-1);
  const doubt = before && !tooFast(before, fix) ? [...track.doubt, fix] : [fix];
  if (doubt.length < AGREEING_FIXES) return { ...track, doubt };
  // A single wrong first position is dropped; a longer route is kept and its missing part counted.
  const restarted: Track =
    track.segments.at(-1)!.length === 1
      ? { ...track, segments: [...track.segments.slice(0, -1), []], doubt: [] }
      : breakTrack(track, "GAP");
  return doubt.reduce(addFix, restarted);
}
