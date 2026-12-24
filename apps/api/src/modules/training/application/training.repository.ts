import type { TrainingSessionCreate, TrainingSetInput } from "@hooma/contracts/training";

export type TrainingSetRecord = TrainingSetInput & {
  readonly id: string;
  readonly updatedAt: Date;
};
export type TrainingSessionInput = Omit<TrainingSessionCreate, "startedAt" | "endedAt"> & {
  readonly startedAt: Date;
  readonly endedAt: Date;
};
export type TrainingSessionRecord = Omit<TrainingSessionInput, "idempotencyKey"> & {
  readonly id: string;
};
export type TrainingSessionPosition = { readonly startedAt: Date; readonly id: string };

/** Every method is limited to one athlete's own rows. */
export interface TrainingRepository {
  listSets(userId: string): Promise<TrainingSetRecord[]>;
  saveSet(
    userId: string,
    id: string,
    input: TrainingSetInput,
    limit: number,
  ): Promise<TrainingSetRecord | "NOT_FOUND" | "LIMIT">;
  deleteSet(userId: string, id: string): Promise<boolean>;
  listSessions(
    userId: string,
    after: TrainingSessionPosition | null,
    take: number,
  ): Promise<TrainingSessionRecord[]>;
  /** Stores a session once per key, then drops the oldest beyond `keep`. */
  saveSession(
    userId: string,
    input: TrainingSessionInput,
    keep: number,
  ): Promise<TrainingSessionRecord>;
  deleteSession(userId: string, id: string): Promise<boolean>;
}
