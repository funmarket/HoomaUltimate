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
  /** Writes a side's frozen lineup once, before the match completes. Rows are never edited afterwards. */
  freezeLineup(
    tournamentId: string,
    matchId: string,
    entryId: string,
    players: readonly { userId: string; role: "STARTER" | "BENCH" }[],
    frozenByUserId: string,
    verifySide: () => Promise<void>,
  ): Promise<void>;
}
