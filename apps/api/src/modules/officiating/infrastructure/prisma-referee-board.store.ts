import { OfficiatingError } from "../domain/officiating-error.js";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  extraTimeRulesSchema,
  officiatingStoppageReasonSchema,
  shootoutLedgerSchema,
} from "@hooma/contracts/officiating";
import { Prisma, type PrismaClient } from "@hooma/database";
import { z } from "zod";
import type {
  AssignmentRow,
  AssignmentStatus,
  BoardRow,
  DeviceRecordingRow,
  EventRow,
  FixtureTx,
  LineupRow,
  NewEvent,
  RefereeBoardStore,
  ReportActionRow,
  ReportRow,
  StoppageRow,
} from "../application/referee-board.store.js";

type Db = PrismaClient;
type Tx = Prisma.TransactionClient;
type FinalizeResult = (
  tx: Tx,
  input: Parameters<NonNullable<FixtureTx["finalizeResult"]>>[0],
) => Promise<void>;

export interface TeamGameBoardContext {
  lock(tx: Tx, gameId: string): Promise<void>;
  lineup(db: Tx, gameId: string): Promise<LineupRow[]>;
  kickoff(tx: Tx, gameId: string, officialId: string, now: Date): Promise<LineupRow[]>;
  assertReviewer(tx: Tx, gameId: string, userId: string): Promise<void>;
  releaseDeclinedAppointment(tx: Tx, gameId: string): Promise<void>;
}

type BoardRecord = {
  id: string;
  tournamentMatchId: string | null;
  teamGameId: string | null;
  enabled: boolean;
  rulesRevision: number | null;
  periodSeconds: number | null;
  extraTimeRules: Prisma.JsonValue;
  phase: BoardRow["phase"];
  periodStartedAt: Date | null;
  elapsedBeforePeriodSeconds: number;
  kickedOffAt: Date | null;
  extraTimePeriodStartSeconds: number | null;
  extraTimeFirstHalfStoppageSeconds: number;
  extraTimeSecondHalfStoppageSeconds: number;
  shootoutLedger: Prisma.JsonValue;
  lastShootoutActivityAt: Date | null;
  shootoutInterruptedAt: Date | null;
  extraTimeStartedAt: Date | null;
  extraTimeHalfTimeEndsAt: Date | null;
  goldenGoalEventId: string | null;
  goldenGoalRemainingMs: number | null;
  operationalDeadlineAt: Date | null;
  pausedAt: Date | null;
  remainingOperationalMs: number | null;
  timedOutAt: Date | null;
  reviewDeadlineAt: Date | null;
  knockoutDecisionDeadlineAt: Date | null;
  stoppageStartedAt: Date | null;
  activeStoppageId: string | null;
  activeStoppageReason: "INJURY" | "SUBSTITUTION" | "DISCIPLINE" | "TIME_WASTING" | "OTHER" | null;
  firstHalfStoppageSeconds: number;
  secondHalfStoppageSeconds: number;
  announcedAddedMinutes: number;
  firstHalfAnnouncedAddedMinutes: number | null;
  secondHalfAnnouncedAddedMinutes: number | null;
  extraTimeFirstHalfAnnouncedAddedMinutes: number | null;
  extraTimeSecondHalfAnnouncedAddedMinutes: number | null;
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
  ownGoal: boolean;
  assistUserId: string | null;
  correctsEventId: string | null;
  voidGoal: boolean;
  cardKind: EventRow["cardKind"];
  foulEventId: string | null;
  periodNumber: number;
  clockSeconds: number;
  revision: number;
  recordedAt: Date;
};

const stoppageCommandReceiptsSchema = z.array(
  z.object({
    commandKey: z.string().min(8).max(64),
    command: z.enum(["START", "SET_REASON", "END"]),
    payloadDigest: z.string().regex(/^[a-f0-9]{64}$/),
  }),
);

function toStoppage(record: {
  id: string;
  periodNumber: number;
  reason: string | null;
  startedAt: Date;
  endedAt: Date | null;
  elapsedSeconds: number | null;
  commandReceipts: Prisma.JsonValue;
}): StoppageRow {
  return {
    id: record.id,
    periodNumber: record.periodNumber,
    reason: record.reason ? officiatingStoppageReasonSchema.parse(record.reason) : null,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    elapsedSeconds: record.elapsedSeconds,
    commandReceipts: stoppageCommandReceiptsSchema.parse(record.commandReceipts),
  };
}

const OPEN_STATUSES: AssignmentStatus[] = ["PENDING", "ACTIVE"];

function toBoard(record: BoardRecord): BoardRow {
  if ((record.tournamentMatchId === null) === (record.teamGameId === null)) {
    throw new OfficiatingError(
      "OFFICIATING_MATCH_CONTEXT_INVALID",
      "An officiating match must have exactly one owning context",
    );
  }
  return {
    id: record.id,
    enabled: record.enabled,
    rules:
      record.rulesRevision !== null && record.periodSeconds !== null
        ? {
            revision: record.rulesRevision,
            periodSeconds: record.periodSeconds,
            ...(record.extraTimeRules !== null && {
              extraTime: extraTimeRulesSchema.parse(record.extraTimeRules),
            }),
          }
        : null,
    phase: record.phase,
    periodStartedAt: record.periodStartedAt,
    elapsedBeforePeriodSeconds: record.elapsedBeforePeriodSeconds,
    kickedOffAt: record.kickedOffAt,
    extraTimePeriodStartSeconds: record.extraTimePeriodStartSeconds,
    extraTimeFirstHalfStoppageSeconds: record.extraTimeFirstHalfStoppageSeconds,
    extraTimeSecondHalfStoppageSeconds: record.extraTimeSecondHalfStoppageSeconds,
    shootoutLedger:
      record.shootoutLedger != null ? shootoutLedgerSchema.parse(record.shootoutLedger) : null,
    lastShootoutActivityAt: record.lastShootoutActivityAt,
    shootoutInterruptedAt: record.shootoutInterruptedAt,
    extraTimeStartedAt: record.extraTimeStartedAt,
    extraTimeHalfTimeEndsAt: record.extraTimeHalfTimeEndsAt,
    goldenGoalEventId: record.goldenGoalEventId,
    goldenGoalRemainingMs: record.goldenGoalRemainingMs,
    operationalDeadlineAt: record.operationalDeadlineAt,
    pausedAt: record.pausedAt,
    remainingOperationalMs: record.remainingOperationalMs,
    timedOutAt: record.timedOutAt,
    reviewDeadlineAt: record.reviewDeadlineAt,
    knockoutDecisionDeadlineAt: record.knockoutDecisionDeadlineAt,
    stoppageStartedAt: record.stoppageStartedAt,
    activeStoppageId: record.activeStoppageId,
    activeStoppageReason: record.activeStoppageReason,
    firstHalfStoppageSeconds: record.firstHalfStoppageSeconds,
    secondHalfStoppageSeconds: record.secondHalfStoppageSeconds,
    announcedAddedMinutes: record.announcedAddedMinutes,
    firstHalfAnnouncedAddedMinutes: record.firstHalfAnnouncedAddedMinutes,
    secondHalfAnnouncedAddedMinutes: record.secondHalfAnnouncedAddedMinutes,
    extraTimeFirstHalfAnnouncedAddedMinutes: record.extraTimeFirstHalfAnnouncedAddedMinutes,
    extraTimeSecondHalfAnnouncedAddedMinutes: record.extraTimeSecondHalfAnnouncedAddedMinutes,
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

function toDeviceRecording(record: DeviceRecordingRow): DeviceRecordingRow {
  return record;
}

function toEvent(record: EventRecord): EventRow {
  return {
    id: record.id,
    commandKey: record.commandKey,
    kind: record.kind,
    side: record.side,
    playerUserId: record.playerUserId,
    incomingUserId: record.incomingUserId,
    ownGoal: record.ownGoal,
    assistUserId: record.assistUserId,
    correctsEventId: record.correctsEventId,
    voidGoal: record.voidGoal,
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
  ownGoal: true,
  assistUserId: true,
  correctsEventId: true,
  voidGoal: true,
  cardKind: true,
  foulEventId: true,
  periodNumber: true,
  clockSeconds: true,
  revision: true,
  recordedAt: true,
} as const;

export class PrismaRefereeBoardStore implements RefereeBoardStore {
  private readonly transactionScope = new AsyncLocalStorage<FixtureTx>();

  constructor(
    private readonly db: Db,
    private readonly teamGame?: TeamGameBoardContext,
    private readonly finalizeResult?: FinalizeResult,
  ) {}

  transaction<T>(work: (tx: FixtureTx) => Promise<T>): Promise<T> {
    const current = this.transactionScope.getStore();
    if (current) return work(current);
    return this.db.$transaction((tx) => {
      const resultWriter = this.finalizeResult;
      const fixture = fixtureTx(tx, this.teamGame);
      const context = resultWriter
        ? {
            ...fixture,
            finalizeResult: (input: Parameters<NonNullable<FixtureTx["finalizeResult"]>>[0]) =>
              resultWriter(tx, input),
          }
        : fixture;
      return this.transactionScope.run(context, () => work(context));
    });
  }

  async listAssignments(officialUserId: string, cursor?: string) {
    const rows = await this.db.officiatingAssignment.findMany({
      where: {
        officialUserId,
        status: { in: OPEN_STATUSES },
        officiatingMatch: this.teamGame
          ? { teamGameId: { not: null } }
          : { tournamentMatchId: { not: null } },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: "asc" },
      take: 21,
      select: {
        id: true,
        status: true,
        officiatingMatch: {
          select: {
            teamGameId: true,
            match: { select: { id: true, tournamentId: true } },
          },
        },
      },
    });
    const items: import("../application/referee-board.store.js").RefereeAssignmentRef[] = [];
    for (const row of rows.slice(0, 20)) {
      if (row.status !== "PENDING" && row.status !== "ACTIVE") continue;
      const board = row.officiatingMatch;
      if (board.match) {
        items.push({
          id: row.id,
          status: row.status,
          context: { type: "TOURNAMENT", tournamentId: board.match.tournamentId, matchId: board.match.id },
        });
      } else if (board.teamGameId) {
        items.push({
          id: row.id,
          status: row.status,
          context: { type: "TEAM_GAME", gameId: board.teamGameId },
        });
      }
    }
    return { items, nextCursor: rows.length > 20 ? rows[19]!.id : null };
  }

  async readBoard(tournamentMatchId: string) {
    const record = await this.db.officiatingMatch.findUnique({
      where: this.teamGame ? { teamGameId: tournamentMatchId } : { tournamentMatchId },
    });
    const lineup = this.teamGame
      ? await this.teamGame.lineup(this.db, tournamentMatchId)
      : await this.db.tournamentMatchLineup.findMany({
          where: { matchId: tournamentMatchId },
          select: { userId: true, entryId: true, role: true },
        });
    if (!record) {
      return {
        board: null,
        open: null,
        events: [],
        lineup,
        report: null,
        reportActions: [],
        deviceRecording: null,
        stoppageHistory: [],
      };
    }
    const [assignment, events, report, deviceRecording, stoppageHistory] = await Promise.all([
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
      this.db.officiatingDeviceRecording.findFirst({
        where: { officiatingMatchId: record.id },
        orderBy: { createdAt: "desc" },
        select: {
          state: true,
          lastAcceptedSequence: true,
          lastAcknowledgedSequence: true,
          closedAt: true,
        },
      }),
      this.db.officiatingStoppage.findMany({
        where: { officiatingMatchId: record.id },
        orderBy: [{ startedAt: "asc" }, { id: "asc" }],
      }),
    ]);
    return {
      board: toBoard(record),
      open: assignment ? toAssignment(assignment) : null,
      events: events.map(toEvent),
      lineup,
      report: report ? toReport(report) : null,
      reportActions: report ? await this.reportActions(report.id) : [],
      deviceRecording,
      stoppageHistory: stoppageHistory.map(toStoppage),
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
  actorUserId: string | null;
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
  homePenalties: number | null;
  awayPenalties: number | null;
  firstHalfStoppageSeconds: number;
  secondHalfStoppageSeconds: number;
  eventCount: number;
  factsDigest: string;
  advancementWinnerSide?: ReportRow["advancementWinnerSide"];
  advancementMethod?: ReportRow["advancementMethod"];
  advancementEvidence?: Prisma.JsonValue;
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
    homePenalties: record.homePenalties,
    awayPenalties: record.awayPenalties,
    firstHalfStoppageSeconds: record.firstHalfStoppageSeconds,
    secondHalfStoppageSeconds: record.secondHalfStoppageSeconds,
    eventCount: record.eventCount,
    factsDigest: record.factsDigest,
    advancementWinnerSide: record.advancementWinnerSide ?? null,
    advancementMethod: record.advancementMethod ?? null,
    advancementEvidence: record.advancementEvidence as Record<string, number | string> | null,
  };
}

function fixtureTx(tx: Tx, teamGame?: TeamGameBoardContext): FixtureTx {
  let deviceCommandAt: Date | null = null;
  return {
    setDeviceCommandTime(at) {
      deviceCommandAt = at;
    },
    deviceCommandTime() {
      return deviceCommandAt;
    },
    async lockBoard(tournamentId, tournamentMatchId) {
      // Always lock the context owner first. TeamGame setup creates the board only after both coaches agree.
      if (teamGame) await teamGame.lock(tx, tournamentMatchId);
      else await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${tournamentId} FOR UPDATE`;
      const created = teamGame
        ? await tx.officiatingMatch.findUnique({
            where: { teamGameId: tournamentMatchId },
            select: { id: true },
          })
        : await tx.officiatingMatch.upsert({
            where: { tournamentMatchId },
            create: { tournamentMatchId },
            update: {},
            select: { id: true },
          });
      if (!created)
        throw new OfficiatingError(
          "OFFICIATING_NOT_ENABLED",
          "Both coaches must approve officiating",
        );
      await tx.$queryRaw`SELECT id FROM "OfficiatingMatch" WHERE id = ${created.id} FOR UPDATE`;
      // Read after the locks: the row is current, so the revision check uses the committed state.
      const record = await tx.officiatingMatch.findUniqueOrThrow({ where: { id: created.id } });
      return toBoard(record);
    },
    async frozenLineup(tournamentMatchId) {
      if (teamGame) return teamGame.lineup(tx, tournamentMatchId);
      return tx.tournamentMatchLineup.findMany({
        where: { matchId: tournamentMatchId },
        select: { userId: true, entryId: true, role: true },
      });
    },
    ...(teamGame && {
      prepareKickoff: (gameId: string, actor: string, now: Date) =>
        teamGame.kickoff(tx, gameId, actor, now),
      assertReviewer: (gameId: string, actor: string) => teamGame.assertReviewer(tx, gameId, actor),
      releaseDeclinedAppointment: (gameId: string) =>
        teamGame.releaseDeclinedAppointment(tx, gameId),
    }),
    async saveBoard(boardId, patch) {
      // Persist the frozen rule snapshot alongside the clock in the same write.
      const { rules, shootoutLedger, ...rest } = patch;
      const data = {
        ...rest,
        ...(shootoutLedger !== undefined && { shootoutLedger: shootoutLedger ?? Prisma.DbNull }),
        ...(rules !== undefined
          ? {
              rulesRevision: rules?.revision ?? null,
              periodSeconds: rules?.periodSeconds ?? null,
              extraTimeRules: rules?.extraTime ?? Prisma.DbNull,
            }
          : {}),
      };
      const record = await tx.officiatingMatch.update({ where: { id: boardId }, data });
      return toBoard(record);
    },
    async createStoppage(boardId, stoppage) {
      const saved = await tx.officiatingStoppage.create({
        data: {
          id: stoppage.id,
          officiatingMatchId: boardId,
          periodNumber: stoppage.periodNumber,
          reason: stoppage.reason,
          startedAt: stoppage.startedAt,
          endedAt: stoppage.endedAt,
          elapsedSeconds: stoppage.elapsedSeconds,
          commandReceipts: stoppage.commandReceipts as unknown as Prisma.InputJsonValue,
        },
      });
      return toStoppage(saved);
    },
    async findStoppage(boardId, stoppageId) {
      const saved = await tx.officiatingStoppage.findFirst({
        where: { id: stoppageId, officiatingMatchId: boardId },
      });
      return saved ? toStoppage(saved) : null;
    },
    async listStoppages(boardId) {
      const records = await tx.officiatingStoppage.findMany({
        where: { officiatingMatchId: boardId },
        orderBy: [{ startedAt: "asc" }, { id: "asc" }],
      });
      return records.map(toStoppage);
    },
    async updateStoppage(stoppageId, patch) {
      const saved = await tx.officiatingStoppage.update({
        where: { id: stoppageId },
        data: {
          ...patch,
          ...(patch.commandReceipts !== undefined && {
            commandReceipts: patch.commandReceipts as unknown as Prisma.InputJsonValue,
          }),
        } as Prisma.OfficiatingStoppageUpdateInput,
      });
      return toStoppage(saved);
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
          ownGoal: event.ownGoal ?? false,
          assistUserId: event.assistUserId ?? null,
          correctsEventId: event.correctsEventId ?? null,
          voidGoal: event.voidGoal ?? false,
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
      const record = await tx.officiatingReport.update({
        where: { id: reportId },
        data: patch as Prisma.OfficiatingReportUncheckedUpdateInput,
      });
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
          createdAt: action.createdAt,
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
    async directoryOfficial(username) {
      const presentation = await tx.userPresentation.findFirst({
        where: { username, refereeDirectoryOptIn: true, user: { identities: { has: "REFEREE" } } },
        select: { userId: true },
      });
      return presentation?.userId ?? null;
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
    async createDeviceRecording(boardId, recording) {
      const saved = await tx.officiatingDeviceRecording.create({
        data: { officiatingMatchId: boardId, ...recording },
      });
      return toDeviceRecording(saved);
    },
    async findDeviceRecordingByDeviceId(boardId, deviceId) {
      const saved = await tx.officiatingDeviceRecording.findFirst({
        where: { officiatingMatchId: boardId, deviceId },
      });
      return saved ? toDeviceRecording(saved) : null;
    },
    async findDeviceRecording(boardId, epoch) {
      const saved = await tx.officiatingDeviceRecording.findFirst({
        where: { id: epoch, officiatingMatchId: boardId },
      });
      return saved ? toDeviceRecording(saved) : null;
    },
    async latestDeviceRecording(boardId) {
      // An unresolved epoch always takes precedence: timestamp ties between a closed epoch and a newly
      // prepared one must never make finalization mistake the old closure for current evidence.
      const open = await tx.officiatingDeviceRecording.findFirst({
        where: {
          officiatingMatchId: boardId,
          state: { in: ["DIRTY_UNCONFIRMED", "SYNCED"] },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if (open) return toDeviceRecording(open);
      const saved = await tx.officiatingDeviceRecording.findFirst({
        where: { officiatingMatchId: boardId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      return saved ? toDeviceRecording(saved) : null;
    },
    async findOpenDeviceRecording(boardId) {
      const saved = await tx.officiatingDeviceRecording.findFirst({
        where: {
          officiatingMatchId: boardId,
          state: { in: ["DIRTY_UNCONFIRMED", "SYNCED"] },
        },
        orderBy: { createdAt: "desc" },
      });
      return saved ? toDeviceRecording(saved) : null;
    },
    async updateDeviceRecording(epoch, patch) {
      const saved = await tx.officiatingDeviceRecording.update({
        where: { id: epoch },
        data: patch,
      });
      return toDeviceRecording(saved);
    },
    async findDeviceCommandReceipt(epoch, sequence) {
      return tx.officiatingDeviceCommandReceipt.findUnique({
        where: { recordingId_sequence: { recordingId: epoch, sequence } },
      });
    },
    async insertDeviceCommandReceipt(receipt) {
      return tx.officiatingDeviceCommandReceipt.create({ data: receipt });
    },
    async latestDeviceCommandReceipt(epoch) {
      return tx.officiatingDeviceCommandReceipt.findFirst({
        where: { recordingId: epoch },
        orderBy: { sequence: "desc" },
      });
    },
    async displayNames(userIds) {
      return displayNamesWith(tx, userIds);
    },
  };
}

/** TeamGame setup calls this only while holding the TeamGame owner lock. */
export function teamGameBoardCommands(tx: Tx) {
  const boardData = fixtureTx(tx);
  return {
    async state(gameId: string) {
      const record = await tx.officiatingMatch.findUnique({ where: { teamGameId: gameId } });
      return record
        ? { board: toBoard(record), report: await boardData.findReport(record.id) }
        : null;
    },
    async updateAppointment(gameId: string, refereeId: string | null, actor: string, now: Date) {
      const current = await tx.officiatingMatch.findUnique({ where: { teamGameId: gameId } });
      if (!current && !refereeId) return;
      const board = current ?? (await tx.officiatingMatch.create({ data: { teamGameId: gameId } }));
      const open = await boardData.openAssignment(board.id);
      if (open) await boardData.setAssignmentStatus(open.id, "REVOKED", now, null);
      if (refereeId) {
        await boardData.createAssignment(board.id, {
          officialUserId: refereeId,
          appointedByUserId: actor,
          respondedAt: null,
          status: "PENDING",
        });
      }
      await boardData.saveBoard(board.id, {
        enabled: refereeId !== null,
        revision: board.revision + 1,
      });
    },
    eligible(userId: string) {
      return boardData.officialEligibility(userId);
    },
  };
}
