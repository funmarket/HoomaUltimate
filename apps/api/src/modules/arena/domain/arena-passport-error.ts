export class ArenaPassportError extends Error {
  override readonly name = "ArenaPassportError";

  constructor(
    readonly status: 404 | 409 | 413 | 415 | 503,
    readonly code:
      | "ARENA_PASSPORT_NOT_FOUND"
      | "ARENA_HIGHLIGHT_LIMIT"
      | "ARENA_PASSPORT_NOT_PUBLISHED"
      | "ARENA_PASSPORT_SPORT_REQUIRED"
      | "ARENA_PICTURE_NOT_FOUND"
      | "ARENA_PICTURE_SIZE_INVALID"
      | "ARENA_PICTURE_TYPE_INVALID"
      | "ARENA_PICTURE_UNAVAILABLE",
    message: string,
  ) {
    super(message);
  }
}
