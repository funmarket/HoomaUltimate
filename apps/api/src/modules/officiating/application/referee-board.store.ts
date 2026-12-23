import type {
  ExtraTimeRules,
  MatchRefereeCandidate,
  OfficiatingPreparationRecord,
  OfficiatingStoppageReason,
  ShootoutLedger,
} from "@hooma/contracts/officiating";
import type { OfficialResultWriter } from "./official-result-writer.js";
import type { ClockState } from "../domain/match-clock.js";

// Ports the Referee Board needs. Officiating owns its own state; fixture identity and result authority stay with
// Tournament (read through RefereeFixturePort) and participant eligibility with Teams (RefereeRosterPort).

export type AssignmentStatus = "PENDING" | "ACTIVE" | "DECLINED" | "REVOKED";

export interface BoardRow extends ClockState {
  readonly preparation?: OfficiatingPreparationRecord | null;
  readonly regulationSecondHalfOffsetSeconds?: number | null;
  readonly halfTimeEndsAt?: Date | null;
  readonly activeStoppageId?: string | null;
  readonly activeStoppageReason?: OfficiatingStoppageReason | null;
  readonly extraTimePeriodStartSeconds: number | null;
  readonly shootoutLedger?: ShootoutLedger | null;
  readonly lastShootoutActivityAt: Date | null;
  readonly shootoutInterruptedAt: Date | null;
  readonly extraTimeStartedAt: Date | null;
  readonly extraTimeHalfTimeEndsAt: Date | null;
  readonly goldenGoalEventId: string | null;
  readonly goldenGoalRemainingMs: number | null;
  readonly operationalDeadlineAt: Date | null;
  readonly pausedAt: Date | null;
  readonly remainingOperationalMs: number | null;
  readonly timedOutAt: Date | null;
  readonly reviewDeadlineAt: Date | null;
  readonly knockoutDecisionDeadlineAt: Date | null;
  readonly id: string;
  readonly enabled: boolean;
}

export type StoppageCommandKind = "START" | "SET_REASON" | "END";
export interface StoppageCommandReceipt {
  readonly commandKey: string;
  readonly command: StoppageCommandKind;
  readonly payloadDigest: string;
}
export interface StoppageRow {
  readonly id: string;
  readonly periodNumber: number;
  readonly reason: OfficiatingStoppageReason | null;
  readonly startedAt: Date;
  readonly endedAt: Date | null;
  readonly elapsedSeconds: number | null;
  readonly commandReceipts: readonly StoppageCommandReceipt[];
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
  readonly ownGoal?: boolean;
  readonly assistUserId?: string | null;
  readonly correctsEventId?: string | null;
  readonly voidGoal?: boolean;
  readonly cardKind: "WARNING" | "YELLOW" | "RED" | null;
  readonly foulEventId: string | null;
  readonly periodNumber: number;
  readonly clockSeconds: number;
  readonly revision: number;
  readonly recordedAt: Date;
}

export type ReportStatus = "SUBMITTED" | "RETURNED" | "CONFIRMING" | "CONFIRMED";

/** The official report for a fixture, as stored. Its facts are fixed at submission; status moves through confirmation. */
export interface ReportRow {
  readonly id: string;
  readonly status: ReportStatus;
  readonly submittedByUserId: string;
  readonly submittedAt: Date;
  readonly boardRevision: number;
  readonly homeScore: number;
  readonly awayScore: number;
  readonly homePenalties?: number | null;
  readonly awayPenalties?: number | null;
  readonly firstHalfStoppageSeconds: number;
  readonly secondHalfStoppageSeconds: number;
  readonly eventCount: number;
  readonly factsDigest: string;
  readonly advancementWinnerSide?: "HOME" | "AWAY" | null;
  readonly advancementMethod?:
    "ADVANCEMENT_BETTER_STATS" | "ADVANCEMENT_COIN_TOSS" | "ADVANCEMENT_REFEREE_DECISION" | null;
  readonly advancementEvidence?: Record<string, number | string> | null;
  /** The latest return reason; set while the report is RETURNED. */
  readonly returnReason: string | null;
  readonly returnedByUserId: string | null;
  readonly returnedAt: Date | null;
  readonly confirmedByUserId: string | null;
  readonly confirmedAt: Date | null;
}

/** The facts an official submits; status and confirmation fields are set by the report workflow. */
export type NewReport = Omit<
  ReportRow,
  | "id"
  | "status"
  | "returnReason"
  | "returnedByUserId"
  | "returnedAt"
  | "confirmedByUserId"
  | "confirmedAt"
  | "advancementWinnerSide"
  | "advancementMethod"
  | "advancementEvidence"
>;

export type ReportAction =
  "SUBMITTED" | "ADVANCEMENT_RESOLVED" | "RETURNED" | "RESUBMITTED" | "CONFIRMING" | "CONFIRMED";

/** One append-only step of the report workflow, with its actor. */
export interface ReportActionRow {
  readonly action: ReportAction;
  readonly actorUserId: string | null;
  readonly reason: string | null;
  readonly boardRevision: number;
  readonly factsDigest: string;
  readonly createdAt: Date;
}

export type DeviceRecordingState = "DIRTY_UNCONFIRMED" | "SYNCED" | "CLOSED" | "OVERRIDDEN";
export interface DeviceRecordingRow {
  readonly id: string;
  readonly officialUserId: string;
  readonly deviceId: string | null;
  readonly recoveryPublicKeyDigest: string | null;
  readonly recoveryTokenCiphertext: string | null;
  readonly tokenDigest: string;
  readonly state: DeviceRecordingState;
  readonly clientClockAnchor: Date;
  readonly serverClockAnchor: Date;
  readonly lastDeviceRecordedAt: Date | null;
  readonly lastAcceptedSequence: number;
  readonly lastAcknowledgedSequence: number;
  readonly lastCommandBoardRevision: number;
  readonly closedAt: Date | null;
  readonly closureSequence: number | null;
  readonly closureBoardRevision: number | null;
  readonly overrideAt: Date | null;
  readonly overrideByUserId: string | null;
  readonly overrideReason: string | null;
  readonly lastShootoutActivityAt: Date | null;
}

export interface DeviceCommandReceiptRow {
  readonly id: string;
  readonly recordingId: string;
  readonly sequence: number;
  readonly idempotencyKey: string;
  readonly payloadDigest: string;
  readonly commandKind: string;
  readonly recordedAt: Date;
  readonly boardRevision: number;
}

export interface NewEvent {
  readonly commandKey: string;
  readonly kind: EventRow["kind"];
  readonly side: EventRow["side"];
  readonly playerUserId: string | null;
  readonly incomingUserId: string | null;
  readonly ownGoal?: boolean;
  readonly assistUserId?: string | null;
  readonly correctsEventId?: string | null;
  readonly voidGoal?: boolean;
  readonly cardKind: EventRow["cardKind"];
  readonly foulEventId: string | null;
  readonly periodNumber: number;
  readonly clockSeconds: number;
  readonly revision: number;
  readonly recordedByUserId: string;
  readonly recordedAt: Date;
}

/** One frozen lineup row, written by Tournament. Officiating reads it and never writes it. */
export interface LineupRow {
  readonly userId: string;
  readonly entryId: string;
  readonly role: "STARTER" | "BENCH";
}

export type OfficialEligibility = "ELIGIBLE" | "MISSING" | "INELIGIBLE";

export interface RefereeInviteRow {
  readonly id: string;
  readonly handle: string;
  readonly tokenHashes: readonly string[];
  readonly createdByUserId: string;
  readonly claimedByUserId: string | null;
  readonly revokedAt: Date | null;
  readonly eventId: string;
  readonly startsAt: Date;
  readonly kickedOffAt: Date | null;
}

export interface FixtureTx {
  finalizeResult?: OfficialResultWriter["apply"];
  setDeviceCommandTime?(at: Date | null): void;
  deviceCommandTime?(): Date | null;
  /**
   * Locks the fixture owner before the Board and returns the Board after both locks are held.
   * The sealed Play exception serves only seal retries and Worker races.
   */
  lockBoard(
    tournamentId: string,
    tournamentMatchId: string,
    allowSealedPlayRetry?: boolean,
  ): Promise<BoardRow>;
  tournamentKickoffFixture?(
    tournamentId: string,
    matchId: string,
  ): Promise<{
    ready: boolean;
    home: string | null;
    away: string | null;
    extraTime?: ExtraTimeRules;
  }>;
  frozenLineup(matchId: string): Promise<LineupRow[]>;
  prepareKickoff?(matchId: string, officialId: string, now: Date): Promise<LineupRow[]>;
  assertReviewer?(matchId: string, userId: string): Promise<void>;
  releaseDeclinedAppointment?(matchId: string): Promise<void>;
  saveBoard(boardId: string, patch: Partial<Omit<BoardRow, "id">>): Promise<BoardRow>;
  createStoppage(boardId: string, stoppage: StoppageRow): Promise<StoppageRow>;
  findStoppage(boardId: string, stoppageId: string): Promise<StoppageRow | null>;
  listStoppages(boardId: string): Promise<StoppageRow[]>;
  updateStoppage(stoppageId: string, patch: Partial<Omit<StoppageRow, "id">>): Promise<StoppageRow>;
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
  findReport(boardId: string): Promise<ReportRow | null>;
  insertReport(boardId: string, report: NewReport): Promise<ReportRow>;
  updateReport(reportId: string, patch: Partial<Omit<ReportRow, "id">>): Promise<ReportRow>;
  insertReportAction(reportId: string, action: ReportActionRow): Promise<void>;
  officialEligibility(userId: string): Promise<OfficialEligibility>;
  /** Revalidate organizer authority after the fixture owner lock is held. */
  isFixtureOrganizer(tournamentId: string, userId: string): Promise<boolean>;
  /** Revalidate directory consent within the appointment transaction; never expose a private identity. */
  directoryOfficial(username: string): Promise<string | null>;
  /** Resolve a private username selection to its canonical account inside the locked transaction. */
  officialByUsername(username: string): Promise<string | null>;
  createRefereeInvite(boardId: string, handle: string, organizerId: string): Promise<void>;
  findRefereeInvite(inviteId: string): Promise<RefereeInviteRow | null>;
  claimRefereeInvite(inviteId: string, userId: string, now: Date): Promise<void>;
  /** Unclaimed invites stop working; returns how many did. */
  revokeOpenRefereeInvites(boardId: string, now: Date): Promise<number>;
  createDeviceRecording(
    boardId: string,
    recording: Omit<
      DeviceRecordingRow,
      | "lastAcceptedSequence"
      | "lastAcknowledgedSequence"
      | "lastDeviceRecordedAt"
      | "closedAt"
      | "closureSequence"
      | "closureBoardRevision"
      | "overrideAt"
      | "overrideByUserId"
      | "overrideReason"
      | "lastShootoutActivityAt"
    >,
  ): Promise<DeviceRecordingRow>;
  findDeviceRecordingByDeviceId(
    boardId: string,
    deviceId: string,
  ): Promise<DeviceRecordingRow | null>;
  findDeviceRecording(boardId: string, epoch: string): Promise<DeviceRecordingRow | null>;
  latestDeviceRecording(boardId: string): Promise<DeviceRecordingRow | null>;
  findOpenDeviceRecording(boardId: string): Promise<DeviceRecordingRow | null>;
  updateDeviceRecording(
    epoch: string,
    patch: Partial<Omit<DeviceRecordingRow, "id" | "officialUserId">>,
  ): Promise<DeviceRecordingRow>;
  findDeviceCommandReceipt(
    epoch: string,
    sequence: number,
  ): Promise<DeviceCommandReceiptRow | null>;
  insertDeviceCommandReceipt(
    receipt: Omit<DeviceCommandReceiptRow, "id">,
  ): Promise<DeviceCommandReceiptRow>;
  latestDeviceCommandReceipt(epoch: string): Promise<DeviceCommandReceiptRow | null>;
  displayNames(userIds: readonly string[]): Promise<Map<string, string>>;
}

export interface RefereeAssignmentRef {
  readonly id: string;
  readonly status: "PENDING" | "ACTIVE";
  readonly context:
    | { type: "TOURNAMENT"; tournamentId: string; matchId: string }
    | { type: "TEAM_GAME"; gameId: string }
    | { type: "PRIVATE"; fixtureId: string }
    | { type: "PLAY"; eventId: string };
}

export interface RefereeBoardStore {
  listAssignments(
    officialUserId: string,
    cursor?: string,
  ): Promise<{
    items: RefereeAssignmentRef[];
    nextCursor: string | null;
  }>;
  transaction<T>(work: (tx: FixtureTx) => Promise<T>): Promise<T>;
  /** Read without locking, for state reads. */
  readBoard(tournamentMatchId: string): Promise<{
    board: BoardRow | null;
    open: AssignmentRow | null;
    events: EventRow[];
    lineup: LineupRow[];
    report: ReportRow | null;
    reportActions: ReportActionRow[];
    stoppageHistory: StoppageRow[];
    deviceRecording: Pick<
      DeviceRecordingRow,
      "state" | "lastAcceptedSequence" | "lastAcknowledgedSequence" | "closedAt"
    > | null;
  }>;
  displayNames(userIds: readonly string[], privateFixtureId?: string): Promise<Map<string, string>>;
  preMatchTeamRoster?(
    matchId: string,
    actor: string,
    now: Date,
  ): Promise<{ lineup: LineupRow[]; ready: boolean }>;
  appointmentCandidates?(teamIds: readonly string[]): Promise<MatchRefereeCandidate[]>;
}

export interface RefereeFixture {
  readonly extraTime?: NonNullable<ClockState["rules"]>["extraTime"];
  readonly tournamentId: string | null;
  readonly tournamentMatchId: string | null;
  readonly competition?: "KNOCKOUT" | "LEAGUE";
  readonly tournamentStatus: "REGISTRATION_OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | null;
  readonly teamGameId?: string;
  readonly privateFixtureId?: string;
  readonly playEventId?: string;
  readonly playAppointmentCandidates?: MatchRefereeCandidate[];
  readonly privateConsentAttested?: boolean;
  readonly privateShareToken?: string;
  readonly abandonedAt?: Date | null;
  readonly isOrganizer: boolean;
  readonly homeEntryId: string | null;
  readonly awayEntryId: string | null;
  readonly homeName: string | null;
  readonly awayName: string | null;
  readonly homeTeamId: string | null;
  readonly awayTeamId: string | null;
  readonly homeBadgeUrl: string | null;
  readonly awayBadgeUrl: string | null;
  readonly scheduledAt: Date | null;
  readonly venueLabel: string | null;
  readonly completed: boolean;
  /** Only redacted display labels; never participant IDs or names in the anonymous teaser. */
  readonly redactedParticipantLabels?: readonly string[];
}

export interface RefereeFixturePort {
  /**
   * The fixture as the viewer may see it, or null when it does not exist or is not visible.
   * A `null` viewer is a signed-out spectator, who is never its organizer or official.
   */
  load(
    viewerUserId: string | null,
    tournamentId: string,
    tournamentMatchId: string,
  ): Promise<RefereeFixture | null>;
  /** Shared private-fixture reads are separate from the owner-only write/Board lookup. */
  loadShared?(viewerUserId: string | null, shareKey: string): Promise<RefereeFixture | null>;
}
