import {
  TRAINING_LIMITS,
  trainingSessionPageSchema,
  trainingSessionSchema,
  trainingSetListSchema,
  trainingSetSchema,
  type TrainingSession,
  type TrainingSessionCreate,
  type TrainingSessionPage,
  type TrainingSet,
  type TrainingSetInput,
  type TrainingSetList,
} from "@hooma/contracts/training";
import { checkTrainingSession } from "@hooma/domain/training";
import { TrainingError } from "../domain/training-error.js";
import type {
  TrainingRepository,
  TrainingSessionPosition,
  TrainingSessionRecord,
  TrainingSetRecord,
} from "./training.repository.js";

const PAGE_SIZE = 20;

const setResponse = (record: TrainingSetRecord) => ({
  ...record,
  updatedAt: record.updatedAt.toISOString(),
});
const sessionResponse = (record: TrainingSessionRecord) => ({
  ...record,
  startedAt: record.startedAt.toISOString(),
  endedAt: record.endedAt.toISOString(),
});

function readCursor(cursor: string): TrainingSessionPosition {
  const [time = "", id = ""] = Buffer.from(cursor, "base64url").toString().split("|");
  const startedAt = new Date(time);
  if (!id || Number.isNaN(startedAt.getTime()))
    throw new TrainingError(400, "TRAINING_CURSOR_INVALID", "This page is not available");
  return { startedAt, id };
}

export class TrainingService {
  constructor(
    private readonly repository: TrainingRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async listSets(userId: string): Promise<TrainingSetList> {
    const records = await this.repository.listSets(userId);
    return trainingSetListSchema.parse({ items: records.map(setResponse) });
  }

  async saveSet(userId: string, id: string, input: TrainingSetInput): Promise<TrainingSet> {
    const saved = await this.repository.saveSet(userId, id, input, TRAINING_LIMITS.sets);
    if (saved === "NOT_FOUND")
      throw new TrainingError(404, "TRAINING_NOT_FOUND", "Training not found");
    if (saved === "LIMIT")
      throw new TrainingError(
        409,
        "TRAINING_SET_LIMIT",
        `You can keep ${TRAINING_LIMITS.sets} trainings. Delete one to add another.`,
      );
    return trainingSetSchema.parse(setResponse(saved));
  }

  async deleteSet(userId: string, id: string): Promise<void> {
    if (!(await this.repository.deleteSet(userId, id)))
      throw new TrainingError(404, "TRAINING_NOT_FOUND", "Training not found");
  }

  async listSessions(userId: string, cursor?: string): Promise<TrainingSessionPage> {
    const after = cursor ? readCursor(cursor) : null;
    const records = await this.repository.listSessions(userId, after, PAGE_SIZE + 1);
    const items = records.slice(0, PAGE_SIZE);
    const last = items.at(-1);
    return trainingSessionPageSchema.parse({
      items: items.map(sessionResponse),
      nextCursor:
        last && records.length > PAGE_SIZE
          ? Buffer.from(`${last.startedAt.toISOString()}|${last.id}`).toString("base64url")
          : null,
    });
  }

  async saveSession(userId: string, input: TrainingSessionCreate): Promise<TrainingSession> {
    const now = this.now();
    const check = checkTrainingSession(input, now);
    if (!check.ok && check.reason !== "FUTURE")
      throw new TrainingError(
        400,
        "TRAINING_SESSION_TIME_INVALID",
        "The start and end of this training do not fit together",
      );
    // A phone clock that runs ahead must not cost the athlete a finished training: keep its length.
    const shift = check.ok ? 0 : Date.parse(input.endedAt) - now.getTime();
    const saved = await this.repository.saveSession(
      userId,
      {
        ...input,
        startedAt: new Date(Date.parse(input.startedAt) - shift),
        endedAt: new Date(Date.parse(input.endedAt) - shift),
      },
      TRAINING_LIMITS.sessions,
    );
    return trainingSessionSchema.parse(sessionResponse(saved));
  }

  async deleteSession(userId: string, id: string): Promise<void> {
    if (!(await this.repository.deleteSession(userId, id)))
      throw new TrainingError(404, "TRAINING_NOT_FOUND", "Training not found");
  }
}
