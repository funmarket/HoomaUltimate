/**
 * Teams application error: an expected, user-facing failure with its HTTP status and stable code.
 * The API error handler maps it, so Teams services never import HTTP transport types.
 */
export class TeamError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TeamError";
  }
}
