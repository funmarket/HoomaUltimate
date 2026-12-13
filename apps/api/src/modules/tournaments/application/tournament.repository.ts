import type {
  TournamentCreate,
  TournamentEntryDecision,
  TournamentListQuery,
  TournamentMatch,
  TournamentMatchResult,
  TournamentMatchSchedule,
  TournamentResultCorrection,
  TournamentResultRevision,
  TournamentSummary,
} from "@hooma/contracts/tournaments";

export interface TournamentRecord extends TournamentSummary {
  readonly organizerUserId: string;
}

/** An entry as Tournaments stores it; Team presentation is resolved by the Teams domain, not here. */
export interface TournamentEntryRecord {
  readonly id: string;
  readonly teamId: string;
  readonly registeredByUserId: string;
  readonly status: "PENDING" | "ACCEPTED" | "REJECTED" | "WITHDRAWN";
  readonly seed: number | null;
  readonly createdAt: string;
}

/** An accepted entry of one Team, with the played and won counts of that entry's official results. */
export interface TeamEntryHistoryRecord {
  readonly tournament: TournamentRecord;
  readonly entryId: string;
  readonly played: number;
  readonly wins: number;
  readonly createdAt: string;
}

export interface TournamentDetailRecord extends TournamentRecord {
  readonly entries: readonly TournamentEntryRecord[];
  readonly matches: readonly TournamentMatch[];
}

/**
 * Persistence port of the Tournament domain. Every mutation locks the Tournament row, so concurrent
 * registrations, decisions, results and cancellations serialize; state violations throw TournamentError.
 */
export interface TournamentRepository {
  create(organizerUserId: string, input: TournamentCreate): Promise<TournamentRecord>;
  list(
    query: TournamentListQuery,
  ): Promise<{ items: TournamentRecord[]; nextCursor: string | null }>;
  find(tournamentId: string): Promise<TournamentRecord | null>;
  getDetail(tournamentId: string): Promise<TournamentDetailRecord | null>;
  findEntry(tournamentId: string, entryId: string): Promise<TournamentEntryRecord | null>;
  /** A Team's accepted entries, most recent first and bounded; official counts only. */
  listTeamEntries(teamId: string): Promise<TeamEntryHistoryRecord[]>;
  register(tournamentId: string, teamId: string, userId: string): Promise<TournamentEntryRecord>;
  decide(
    tournamentId: string,
    entryId: string,
    decision: TournamentEntryDecision["decision"],
  ): Promise<TournamentEntryRecord>;
  withdraw(tournamentId: string, entryId: string): Promise<TournamentEntryRecord>;
  start(
    tournamentId: string,
    seedOrder: readonly string[] | undefined,
    fieldFingerprint?: string,
  ): Promise<void>;
  schedule(
    tournamentId: string,
    matchId: string,
    input: TournamentMatchSchedule,
  ): Promise<TournamentMatch>;
  recordResult(
    tournamentId: string,
    matchId: string,
    input: TournamentMatchResult,
    recordedByUserId: string,
  ): Promise<TournamentMatch>;
  correctResult(
    tournamentId: string,
    matchId: string,
    input: TournamentResultCorrection,
    recordedByUserId: string,
  ): Promise<TournamentMatch>;
  resultHistory(tournamentId: string, matchId: string): Promise<TournamentResultRevision[]>;
  cancel(tournamentId: string): Promise<void>;
}
