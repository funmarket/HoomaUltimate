import type { ClockState } from "../domain/match-clock.js";

// Ports the Referee Board needs. Officiating owns its own state; fixture identity and result authority stay with
// Tournament (read through RefereeFixturePort) and participant eligibility with Teams (RefereeRosterPort).

export type AssignmentStatus = "PENDING" | "ACTIVE" | "DECLINED" | "REVOKED";

export interface BoardRow extends ClockState {
  readonly id: string;
  readonly tournamentMatchId: string;
  readonly enabled: boolean;
}

export interface AssignmentRow {
  readonly id: string;
  readonly officialUserId: string;
  readonly appointedByUserId: string;
  readonly status: AssignmentStatus;
}

export interface EventRow {
  readonly id: string;
  readonly commandKey: string;
  readonly kind: "GOAL" | "FOUL" | "CARD" | "SUB";
  readonly side: "HOME" | "AWAY" | null;
  readonly playerUserId: string | null;
  readonly incomingUserId: string | null;
  readonly cardKind: "WARNING" | "YELLOW" | "RED" | null;
  readonly foulEventId: string | null;
  readonly periodNumber: number;
  readonly clockSeconds: number;
  readonly revision: number;
  readonly recordedAt: Date;
}

export interface NewEvent {
  readonly commandKey: string;
  readonly kind: EventRow["kind"];
  readonly side: EventRow["side"];
  readonly playerUserId: string | null;
  readonly incomingUserId: string | null;
  readonly cardKind: EventRow["cardKind"];
  readonly foulEventId: string | null;
  readonly periodNumber: number;
  readonly clockSeconds: number;
  readonly revision: number;
  readonly recordedByUserId: string;
  readonly recordedAt: Date;
}

export interface FixtureTx {
  /** Returns the board row for the fixture, creating it on first use, and holds a row lock until the transaction ends. */
  lockBoard(tournamentMatchId: string): Promise<BoardRow>;
  saveBoard(
    boardId: string,
    patch: Partial<Omit<BoardRow, "id" | "tournamentMatchId">>,
  ): Promise<BoardRow>;
  openAssignment(boardId: string): Promise<AssignmentRow | null>;
  createAssignment(
    boardId: string,
    input: {
      officialUserId: string;
      appointedByUserId: string;
      status: AssignmentStatus;
      respondedAt: Date | null;
    },
  ): Promise<AssignmentRow>;
  setAssignmentStatus(
    assignmentId: string,
    status: AssignmentStatus,
    now: Date,
    respondedAt: Date | null,
  ): Promise<void>;
  findEventByKey(boardId: string, commandKey: string): Promise<EventRow | null>;
  findEvent(boardId: string, eventId: string): Promise<EventRow | null>;
  insertEvent(boardId: string, event: NewEvent): Promise<EventRow>;
  listEvents(boardId: string): Promise<EventRow[]>;
  userExists(userId: string): Promise<boolean>;
  displayNames(userIds: readonly string[]): Promise<Map<string, string>>;
}

export interface RefereeBoardStore {
  transaction<T>(work: (tx: FixtureTx) => Promise<T>): Promise<T>;
  /** Read without locking, for state reads. */
  readBoard(
    tournamentMatchId: string,
  ): Promise<{ board: BoardRow | null; open: AssignmentRow | null; events: EventRow[] }>;
  displayNames(userIds: readonly string[]): Promise<Map<string, string>>;
}

export interface RefereeFixture {
  readonly tournamentId: string;
  readonly tournamentMatchId: string;
  readonly tournamentStatus: "REGISTRATION_OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  readonly isOrganizer: boolean;
  readonly homeEntryId: string | null;
  readonly awayEntryId: string | null;
  readonly homeName: string | null;
  readonly awayName: string | null;
  readonly homeTeamId: string | null;
  readonly awayTeamId: string | null;
  readonly scheduledAt: Date | null;
  readonly venueLabel: string | null;
  readonly completed: boolean;
}

export interface RefereeFixturePort {
  /** The fixture as the viewer may see it, or null when it does not exist or is not visible. */
  load(
    viewerUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
  ): Promise<RefereeFixture | null>;
}

export interface RefereeRosterPort {
  /** The Team's current active players. Teams owns membership; this is a read-only projection. */
  activePlayerIds(teamId: string): Promise<ReadonlySet<string>>;
}
