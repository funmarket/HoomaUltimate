/**
 * A stopwatch kept as timestamps. Nothing counts ticks, so a locked phone, a hidden tab or a closed
 * app cannot make it lose time, and it can be stored and read back as it is.
 */
export type TrainingClock = {
  /** Milliseconds collected before the current stretch. */
  readonly before: number;
  /** When the current stretch began; null while paused. */
  readonly since: number | null;
};

export const startClock = (now: number): TrainingClock => ({ before: 0, since: now });

export const elapsedMs = ({ before, since }: TrainingClock, now: number): number =>
  before + (since === null ? 0 : Math.max(0, now - since));

export const pauseClock = (clock: TrainingClock, now: number): TrainingClock => ({
  before: elapsedMs(clock, now),
  since: null,
});

export const resumeClock = (clock: TrainingClock, now: number): TrainingClock =>
  clock.since === null ? { ...clock, since: now } : clock;
