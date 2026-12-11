export class WhistleBoardError extends Error {
  readonly code = "WHISTLE_CURSOR_INVALID";
  constructor() {
    super("Invalid Whistle Board cursor");
    this.name = "WhistleBoardError";
  }
}
