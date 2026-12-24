export type TrainingErrorCode =
  | "TRAINING_NOT_FOUND"
  | "TRAINING_SET_LIMIT"
  | "TRAINING_SESSION_TIME_INVALID"
  | "TRAINING_CURSOR_INVALID";

export class TrainingError extends Error {
  override readonly name = "TrainingError";

  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: TrainingErrorCode,
    message: string,
  ) {
    super(message);
  }
}
