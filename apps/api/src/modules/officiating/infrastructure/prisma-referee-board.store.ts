import type { PrismaClient } from "@hooma/database";
import type {
  AssignmentRow,
  AssignmentStatus,
  BoardRow,
  EventRow,
  FixtureTx,
  NewEvent,
  RefereeBoardStore,
  ReportActionRow,
  ReportRow,
} from "../application/referee-board.store.js";

type Db = PrismaClient;
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

type BoardRecord = {
  id: string;
  /** The owning Tournament fixture; null for a TeamGame board, which this store does not read yet. */
  tournamentMatchId: string | null;
  enabled: boolean;
  rulesRevision: number | null;
  periodSeconds: number | null;
  phase: BoardRow["phase"];
  periodStartedAt: Date | null;
  elapsedBeforePeriodSeconds: number;
  kickedOffAt: Date | null;
  stoppageStartedAt: Date | null;
  firstHalfStoppageSeconds: number;
  secondHalfStoppageSeconds: number;
  announcedAddedMinutes: number;
  revision: number;
};

type AssignmentRecord = {
  id: string;
  officialUserId: string;
  appointedByUserId: string;
  status: AssignmentStatus;
};

type EventRecord = {
  id: string;
  commandKey: string;
  kind: EventRow["kind"];
  side: EventRow["side"];
  playerUserId: string | null;
  incomingUserId: string | null;
  cardKind: EventRow["cardKind"];
  foulEventId: string | null;
  periodNumber: number;
  clockSeconds: number;
  revision: number;
  recordedAt: Date;
};

const OPEN_STATUSES: AssignmentStatus[] = ["PENDING", "ACTIVE"];

/**
 * The Tournament-fixture store reads only boards whose owning context is a Tournament fixture. A TeamGame board is
 * valid in the database but has no store path yet, so reaching one here is an invariant failure, not a fallback.
 */
function toBoard(record: BoardRecord): BoardRow {
  if (record.tournamentMatchId === null) {
    throw new Error(
      "Referee Board row has no Tournament match context; TeamGame boards are not wired yet",
    );
  }
  return {
    id: record.id,
    tournamentMatchId: record.tournamentMatchId,
    enabled: record.enabled,
    rules:
      record.rulesRevision !== null && record.periodSeconds !== null
        ? { revision: record.rulesRevision, periodSeconds: record.periodSeconds }
        : null,
    phase: record.phase,
    periodStartedAt: record.periodStartedAt,
    elapsedBeforePeriodSeconds: record.elapsedBeforePeriodSeconds,
    kickedOffAt: record.kickedOffAt,
    stoppageStartedAt: record.stoppageStartedAt,
    firstHalfStoppageSeconds: record.firstHalfStoppageSeconds,
    secondHalfStoppageSeconds: record.secondHalfStoppageSeconds,
    announcedAddedMinutes: record.announcedAddedMinutes,
    revision: record.revision,
  };
}

function toAssignment(record: AssignmentRecord): AssignmentRow {
  return {
    id: record.id,
    officialUserId: record.officialUserId,
    appointedByUserId: record.appointedByUserId,
    status: record.status,
  };
}

function toEvent(record: EventRecord): EventRow {
  return {
    id: record.id,
    commandKey: record.commandKey,
    kind: record.kind,
    side: record.side,
    playerUserId: record.playerUserId,
    incomingUserId: record.incomingUserId,
    cardKind: record.cardKind,
    foulEventId: record.foulEventId,
    periodNumber: record.periodNumber,
    clockSeconds: record.clockSeconds,
    revision: record.revision,
    recordedAt: record.recordedAt,
  };
}

const EVENT_SELECT = {
  id: true,
  commandKey: true,
  kind: true,
  side: true,
  playerUserId: true,
  incomingUserId: true,
  cardKind: true,
  foulEventId: true,
  periodNumber: true,
  clockSeconds: true,
  revision: true,
  recordedAt: true,
} as const;

export class PrismaRefereeBoardStore implements RefereeBoardStore {
  constructor(private readonly db: Db) {}

  transaction<T>(work: (tx: FixtureTx) => Promise<T>): Promise<T> {
    return this.db.$transaction((tx) => work(fixtureTx(tx)));
  }

  async readBoard(tournamentMatchId: string) {
    const record = await this.db.officiatingMatch.findUnique({ where: { tournamentMatchId } });
    const lineup = await this.db.tournamentMatchLineup.findMany({
      where: { matchId: tournamentMatchId },
      select: { userId: true, entryId: true, role: true },
    });
    if (!record) {
      return { board: null, open: null, events: [], lineup, report: null, reportActions: [] };
    }
    const [assignment, events, report] = await Promise.all([
      this.db.officiatingAssignment.findFirst({
        where: { officiatingMatchId: record.id, status: { in: OPEN_STATUSES } },
        select: { id: true, officialUserId: true, appointedByUserId: true, status: true },
      }),
      this.db.officiatingEvent.findMany({
        where: { officiatingMatchId: record.id },
        orderBy: { revision: "asc" },
        select: EVENT_SELECT,
      }),
      this.db.officiatingReport.findUnique({ where: { officiatingMatchId: record.id } }),
    ]);
    return {
      board: toBoard(record),
      open: assignment ? toAssignment(assignment) : null,
      events: events.map(toEvent),
      lineup,
      report: report ? toReport(report) : null,
      reportActions: report ? await this.reportActions(report.id) : [],
    };
  }

  async displayNames(userIds: readonly string[]): Promise<Map<string, string>> {
    return displayNamesWith(this.db, userIds);
  }

  private async reportActions(reportId: string) {
    const records = await this.db.officiatingReportAction.findMany({
      where: { reportId },
      orderBy: { createdAt: "asc" },
      select: REPORT_ACTION_SELECT,
    });
    return records.map(toReportAction);
  }
}

const REPORT_ACTION_SELECT = {
  action: true,
  actorUserId: true,
  reason: true,
  boardRevision: true,
  factsDigest: true,
  createdAt: true,
} as const;

function toReportAction(record: {
  action: ReportActionRow["action"];
  actorUserId: string;
  reason: string | null;
  boardRevision: number;
  factsDigest: string;
  createdAt: Date;
}): ReportActionRow {
  return {
    action: record.action,
    actorUserId: record.actorUserId,
    reason: record.reason,
    boardRevision: record.boardRevision,
    factsDigest: record.factsDigest,
    createdAt: record.createdAt,
  };
}

async function displayNamesWith(
  db: Db | Tx,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return new Map();
  const rows = await db.userPresentation.findMany({
    where: { userId: { in: unique } },
    select: { userId: true, displayName: true },
  });
  return new Map(rows.map((row) => [row.userId, row.displayName]));
}

function toReport(record: {
  id: string;
  status: ReportRow["status"];
  returnReason: string | null;
  returnedByUserId: string | null;
  returnedAt: Date | null;
  confirmedByUserId: string | null;
  confirmedAt: Date | null;
  submittedByUserId: string;
  submittedAt: Date;
  boardRevision: number;
  homeScore: number;
  awayScore: number;
  firstHalfStoppageSeconds: number;
  secondHalfStoppageSeconds: number;
  eventCount: number;
  factsDigest: string;
}): ReportRow {
  return {
    id: record.id,
    status: record.status,
    returnReason: record.returnReason,
    returnedByUserId: record.returnedByUserId,
    returnedAt: record.returnedAt,
    confirmedByUserId: record.confirmedByUserId,
    confirmedAt: record.confirmedAt,
    submittedByUserId: record.submittedByUserId,
    submittedAt: record.submittedAt,
    boardRevision: record.boardRevision,
    homeScore: record.homeScore,
    awayScore: record.awayScore,
    firstHalfStoppageSeconds: record.firstHalfStoppageSeconds,
    secondHalfStoppageSeconds: record.secondHalfStoppageSeconds,
    eventCount: record.eventCount,
    factsDigest: record.factsDigest,
  };
}

function fixtureTx(tx: Tx): FixtureTx {
  return {
    async lockBoard(tournamentId, tournamentMatchId) {
      // Tournament row first, the same order Tournament's writes use (lockTournament, then the FixtureOfficiationGuard reads), so the two domains never deadlock.
      await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${tournamentId} FOR UPDATE`;
      const created = await tx.officiatingMatch.upsert({
        where: { tournamentMatchId },
        create: { tournamentMatchId },
        update: {},
        select: { id: true },
      });
      await tx.$queryRaw`SELECT id FROM "OfficiatingMatch" WHERE id = ${created.id} FOR UPDATE`;
      // Read after the locks: the row is current, so the revision check uses the committed state.
      const record = await tx.officiatingMatch.findUniqueOrThrow({ where: { id: created.id } });
      return toBoard(record);
    },
    async frozenLineup(tournamentMatchId) {
      return tx.tournamentMatchLineup.findMany({
        where: { matchId: tournamentMatchId },
        select: { userId: true, entryId: true, role: true },
      });
    },
    async saveBoard(boardId, patch) {
      // The rules snapshot is stored as two columns; the rest of the patch maps one-to-one onto the row.
      const { rules, ...rest } = patch;
      const data = {
        ...rest,
        ...(rules !== undefined
          ? { rulesRevision: rules?.revision ?? null, periodSeconds: rules?.periodSeconds ?? null }
          : {}),
      };
      const record = await tx.officiatingMatch.update({ where: { id: boardId }, data });
      return toBoard(record);
    },
    async openAssignment(boardId) {
      const record = await tx.officiatingAssignment.findFirst({
        where: { officiatingMatchId: boardId, status: { in: OPEN_STATUSES } },
        select: { id: true, officialUserId: true, appointedByUserId: true, status: true },
      });
      return record ? toAssignment(record) : null;
    },
    async createAssignment(boardId, input) {
      const record = await tx.officiatingAssignment.create({
        data: {
          officiatingMatchId: boardId,
          officialUserId: input.officialUserId,
          appointedByUserId: input.appointedByUserId,
          status: input.status,
          respondedAt: input.respondedAt,
        },
        select: { id: true, officialUserId: true, appointedByUserId: true, status: true },
      });
      return toAssignment(record);
    },
    async setAssignmentStatus(assignmentId, status, now, respondedAt) {
      const ends = status === "REVOKED" || status === "DECLINED";
      await tx.officiatingAssignment.update({
        where: { id: assignmentId },
        data: {
          status,
          ...(respondedAt ? { respondedAt } : {}),
          ...(ends ? { endedAt: now } : {}),
        },
      });
    },
    async findEventByKey(boardId, commandKey) {
      const record = await tx.officiatingEvent.findUnique({
        where: { officiatingMatchId_commandKey: { officiatingMatchId: boardId, commandKey } },
        select: EVENT_SELECT,
      });
      return record ? toEvent(record) : null;
    },
    async findEvent(boardId, eventId) {
      const record = await tx.officiatingEvent.findFirst({
        where: { id: eventId, officiatingMatchId: boardId },
        select: EVENT_SELECT,
      });
      return record ? toEvent(record) : null;
    },
    async insertEvent(boardId, event: NewEvent) {
      const record = await tx.officiatingEvent.create({
        data: {
          officiatingMatchId: boardId,
          commandKey: event.commandKey,
          kind: event.kind,
          side: event.side,
          playerUserId: event.playerUserId,
          incomingUserId: event.incomingUserId,
          cardKind: event.cardKind,
          foulEventId: event.foulEventId,
          periodNumber: event.periodNumber,
          clockSeconds: event.clockSeconds,
          revision: event.revision,
          recordedByUserId: event.recordedByUserId,
          recordedAt: event.recordedAt,
        },
        select: EVENT_SELECT,
      });
      return toEvent(record);
    },
    async findReport(boardId) {
      const record = await tx.officiatingReport.findUnique({
        where: { officiatingMatchId: boardId },
      });
      return record ? toReport(record) : null;
    },
    async insertReport(boardId, report) {
      const record = await tx.officiatingReport.create({
        data: { officiatingMatchId: boardId, status: "SUBMITTED", ...report },
      });
      return toReport(record);
    },
    async updateReport(reportId, patch) {
      const record = await tx.officiatingReport.update({ where: { id: reportId }, data: patch });
      return toReport(record);
    },
    async insertReportAction(reportId, action) {
      await tx.officiatingReportAction.create({
        data: {
          reportId,
          action: action.action,
          actorUserId: action.actorUserId,
          reason: action.reason,
          boardRevision: action.boardRevision,
          factsDigest: action.factsDigest,
        },
      });
    },
    async listEvents(boardId) {
      const records = await tx.officiatingEvent.findMany({
        where: { officiatingMatchId: boardId },
        orderBy: { revision: "asc" },
        select: EVENT_SELECT,
      });
      return records.map(toEvent);
    },
    async officialEligibility(userId) {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
      if (!user) return "MISSING";
      // An official needs a canonical display identity to be shown on the board. Sanctions and conflict-of-interest
      // rules are not yet decided, so they are not enforced here.
      const presentation = await tx.userPresentation.findUnique({
        where: { userId },
        select: { userId: true },
      });
      return presentation ? "ELIGIBLE" : "INELIGIBLE";
    },
    async displayNames(userIds) {
      return displayNamesWith(tx, userIds);
    },
  };
}
