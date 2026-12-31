import type { FixtureFilters } from "@hooma/contracts/team-games";
import type { PublicTeamFixture } from "@hooma/contracts/team-games";
import type {
  TournamentCreate,
  TournamentFrozenLineup,
  TournamentInvitationDecision,
  TournamentEntryDecision,
  TournamentListQuery,
  TournamentMatch,
  TournamentMatchResult,
  TournamentMatchSchedule,
  TournamentResultCorrection,
  TournamentResultRevision,
  TournamentSummary,
  TournamentVenue,
} from "@hooma/contracts/tournaments";

export type TournamentCreateRecord = Omit<TournamentCreate, "venue"> & { venue?: TournamentVenue };
export type TournamentScheduleRecord = Omit<TournamentMatchSchedule, "venue"> & {
  venue?: TournamentVenue | null;
};

export interface TournamentRecord extends TournamentSummary {
  readonly organizerUserId: string;
}

/** An entry as Tournaments stores it; Team presentation is resolved by the Teams domain, not here. */
export interface TournamentEntryRecord {
  readonly id: string;
  readonly teamId: string;
  readonly registeredByUserId: string;
  readonly status: "INVITED" | "PENDING" | "ACCEPTED" | "REJECTED" | "WITHDRAWN";
  readonly revision: number;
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

/** A projected fact as a person sees it: the fixture it belongs to and the facts themselves. */
export interface ConfirmedFactView {
  readonly tournamentId: string;
  readonly tournamentMatchId: string;
  readonly round: number;
  readonly role: "PLAYER" | "REFEREE";
  readonly teamEntryId: string | null;
  readonly appearance: boolean;
  readonly goals: number;
  readonly assists?: number;
  readonly playingSeconds?: number | null;
  readonly yellowCards: number;
  readonly redCards: number;
  /** Fouls attributed to this person in the confirmed log. A confirmed zero is 0; an untracked fixture has no row. */
  readonly fouls: number;
  readonly confirmedAt: Date;
}

/** One confirmed fact about a person in a fixture, as written to the T08 projection. */
export interface ConfirmedFactRecord {
  readonly userId: string;
  readonly role: "PLAYER" | "REFEREE";
  readonly teamEntryId: string | null;
  readonly appearance: boolean;
  readonly goals: number;
  readonly assists?: number;
  readonly playingSeconds?: number | null;
  readonly yellowCards: number;
  readonly redCards: number;
  readonly fouls: number;
}

/** A result confirmed from an official report, applied by Tournament in one transaction. */
export interface OfficialResultRecord {
  readonly tournamentId: string;
  readonly matchId: string;
  readonly result: TournamentMatchResult;
  /** Opaque reference to the confirmed report; a replay with the same reference applies nothing new. */
  readonly reportRef: string;
  readonly recordedByUserId: string;
  readonly facts: ReadonlyArray<ConfirmedFactRecord>;
  readonly advancement?: {
    readonly winnerSide: "HOME" | "AWAY";
    readonly method:
      "ADVANCEMENT_BETTER_STATS" | "ADVANCEMENT_COIN_TOSS" | "ADVANCEMENT_REFEREE_DECISION";
  };
}

/**
 * Persistence port of the Tournament domain. Every mutation locks the Tournament row, so concurrent
 * registrations, decisions, results and cancellations serialize; state violations throw TournamentError.
 */
export type PublicTournamentFixture = { venuePlaceId?: string } & Omit<
  PublicTeamFixture,
  "home" | "away"
> & {
    homeTeamId: string;
    awayTeamId: string;
  };

export interface TournamentRepository {
  publicFixtures(
    cursor?: string,
    live?: boolean,
    filters?: Omit<FixtureFilters, "country"> & { countryTeamIds?: readonly string[] },
  ): Promise<{
    items: PublicTournamentFixture[];
    nextCursor: string | null;
  }>;
  setMatchBroadcast(
    tournamentId: string,
    matchId: string,
    userId: string,
    link: string | null,
  ): Promise<boolean>;
  create(organizerUserId: string, input: TournamentCreateRecord): Promise<TournamentRecord>;
  list(
    query: TournamentListQuery,
  ): Promise<{ items: TournamentRecord[]; nextCursor: string | null }>;
  find(tournamentId: string): Promise<TournamentRecord | null>;
  getDetail(tournamentId: string): Promise<TournamentDetailRecord | null>;
  findEntry(tournamentId: string, entryId: string): Promise<TournamentEntryRecord | null>;
  /** A Team's accepted entries, most recent first and bounded; official counts only. */
  listTeamEntries(teamId: string): Promise<TeamEntryHistoryRecord[]>;
  register(tournamentId: string, teamId: string, userId: string): Promise<TournamentEntryRecord>;
  invite(tournamentId: string, teamId: string, organizerId: string): Promise<TournamentEntryRecord>;
  respondToInvitation(
    tournamentId: string,
    entryId: string,
    managerId: string,
    input: TournamentInvitationDecision,
  ): Promise<TournamentEntryRecord>;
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
    input: TournamentScheduleRecord,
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
  recordOfficialResult(record: OfficialResultRecord): Promise<TournamentMatch>;
  /** The confirmed facts about one canonical person, newest fixture first. Self-only is enforced by the caller. */
  confirmedFactsForUser(userId: string): Promise<ConfirmedFactView[]>;
  /** The confirmed facts of one fixture, in one query. Authority is checked by the caller. */
  confirmedFactsForMatch(tournamentMatchId: string): Promise<ConfirmedFactRecord[]>;
  resultHistory(tournamentId: string, matchId: string): Promise<TournamentResultRevision[]>;
  cancel(tournamentId: string): Promise<void>;
  readFrozenLineup(
    tournamentId: string,
    matchId: string,
    entryId: string,
  ): Promise<TournamentFrozenLineup>;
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
