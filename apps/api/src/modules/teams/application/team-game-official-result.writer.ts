/**
 * Teams-owned official result of a TeamGame. Officiating confirms a report and writes the result through this port;
 * Teams validates it against the game and stores it. Officiating never writes Teams' tables directly.
 */

export type TeamGameFactSide = "HOME" | "AWAY";

export interface TeamGameOfficialFactInput {
  readonly userId: string;
  readonly role: "PLAYER" | "REFEREE";
  /** The side a player featured for. Null for the referee. */
  readonly side: TeamGameFactSide | null;
  readonly appearance: boolean;
  readonly goals: number;
  readonly assists?: number;
  readonly playingSeconds?: number;
  readonly yellowCards: number;
  readonly redCards: number;
  readonly fouls: number;
}

export interface TeamGameOfficialResultInput {
  readonly gameId: string;
  readonly homeScore: number;
  readonly awayScore: number;
  /** The confirmed report this result came from. One report, one result: a replay is idempotent. */
  readonly reportRef: string;
  readonly recordedByUserId: string;
  readonly facts: readonly TeamGameOfficialFactInput[];
}

/** RECORDED when this call stored the result; REPLAYED when the same report had already been stored. */
export type TeamGameOfficialResultOutcome = "RECORDED" | "REPLAYED";

export interface TeamGameOfficialResultWriter {
  record(input: TeamGameOfficialResultInput): Promise<TeamGameOfficialResultOutcome>;
}
