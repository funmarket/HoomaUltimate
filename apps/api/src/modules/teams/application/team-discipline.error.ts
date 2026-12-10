/** Application-layer error for Team discipline; the HTTP layer maps it to an API error. */
export class TeamDisciplineError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TeamDisciplineError";
  }
}
