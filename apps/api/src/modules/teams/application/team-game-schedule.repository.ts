export interface TeamGameScheduleGame {
  readonly id: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  readonly homeTeamId: string;
  readonly awayTeamId: string;
}

export interface TeamGameScheduleProposalRecord {
  readonly id: string;
  readonly gameId: string;
  readonly proposedByTeamId: string;
  readonly proposedByUserId: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly placeId: string | null;
  readonly venueName: string | null;
  readonly address: string | null;
  readonly place?: { city: string | null; countryCode: string | null } | null;
  readonly venueCity?: string | null;
  readonly venueCountryCode?: string | null;
  readonly status: "PENDING" | "ACCEPTED" | "DECLINED" | "WITHDRAWN" | "SUPERSEDED";
  readonly respondedAt: Date | null;
  readonly createdAt: Date;
}

export interface ProposalDetails {
  startsAt: Date;
  endsAt: Date;
  placeId: string | null;
  venueName: string | null;
  address: string | null;
  venueCity?: string | null;
  venueCountryCode?: string | null;
}

export type ScheduleWriteResult<T> =
  | {
      status:
        "GAME_NOT_FOUND" | "GAME_CLOSED" | "PROPOSAL_NOT_FOUND" | "NOT_PENDING" | "PLACE_NOT_FOUND";
    }
  | { status: "OK"; value: T };

export interface TeamGameScheduleRepository {
  getGame(gameId: string): Promise<TeamGameScheduleGame | null>;
  list(gameId: string): Promise<TeamGameScheduleProposalRecord[]>;
  getProposal(gameId: string, proposalId: string): Promise<TeamGameScheduleProposalRecord | null>;
  /** Atomic per game: supersedes any pending proposal and records the new one. */
  propose(input: {
    gameId: string;
    teamId: string;
    userId: string;
    details: ProposalDetails;
  }): Promise<ScheduleWriteResult<TeamGameScheduleProposalRecord>>;
  /** Atomic per game. Accepting writes the kickoff onto the game and confirms it. */
  respond(input: {
    gameId: string;
    proposalId: string;
    userId: string;
    decision: "ACCEPT" | "DECLINE" | "WITHDRAW";
    now: Date;
  }): Promise<ScheduleWriteResult<TeamGameScheduleProposalRecord>>;
}
