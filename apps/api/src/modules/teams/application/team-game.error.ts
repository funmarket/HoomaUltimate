/** Application-layer error for TeamGame workflows; the HTTP layer maps it to an API error. */
export class TeamGameError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TeamGameError";
  }
}
