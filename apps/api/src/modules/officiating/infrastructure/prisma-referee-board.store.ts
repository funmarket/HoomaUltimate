import { writeRefereeAppointment } from "../application/referee-board.service.js";
import { playOrganizer, playLineup } from "./prisma-play-referee-fixture.js";
import { readTeamRefereeCandidates } from "./prisma-referee-roster.reader.js";
import { OfficiatingError } from "../domain/officiating-error.js";
import { privateParticipantLabel } from "../domain/private-participants.js";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  extraTimeRulesSchema,
  officiatingPreparationRecordSchema,
  regulationRulesSchema,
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
  RefereeAssignmentRef,
  RefereeBoardStore,
  RefereeInviteRow,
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
  preMatch(
    db: Tx,
    gameId: string,
    actor: string,
    now: Date,
  ): Promise<{ lineup: LineupRow[]; ready: boolean }>;
  lineup(db: Tx, gameId: string): Promise<LineupRow[]>;
  kickoff(tx: Tx, gameId: string, officialId: string, now: Date): Promise<LineupRow[]>;
  assertReviewer(tx: Tx, gameId: string, userId: string): Promise<void>;
  releaseDeclinedAppointment(tx: Tx, gameId: string): Promise<void>;
}

type BoardRecord = {
  id: string;
  tournamentMatchId: string | null;
  teamGameId: string | null;
  privateFixtureId: string | null;
  playEventId: string | null;
  enabled: boolean;
  rulesRevision: number | null;
  periodSeconds: number | null;
  extraTimeRules: Prisma.JsonValue;
  preparation: Prisma.JsonValue;
  regulationRules: Prisma.JsonValue;
  halfTimeEndsAt: Date | null;
  regulationSecondHalfOffsetSeconds: number | null;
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
  externalPlayerId: string | null;
  externalIncomingId: string | null;
  externalAssistId: string | null;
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
  if (
    [
      record.tournamentMatchId,
      record.teamGameId,
      record.privateFixtureId,
      record.playEventId,
    ].filter(Boolean).length !== 1
  ) {
    throw new OfficiatingError(
      "OFFICIATING_MATCH_CONTEXT_INVALID",
      "An officiating match must have exactly one owning context",
    );
  }
  return {
    id: record.id,
    enabled: record.enabled,
    preparation:
      record.preparation === null
        ? null
        : officiatingPreparationRecordSchema.parse(record.preparation),
    halfTimeEndsAt: record.halfTimeEndsAt,
    regulationSecondHalfOffsetSeconds: record.regulationSecondHalfOffsetSeconds,
    rules:
      record.rulesRevision !== null && record.periodSeconds !== null
        ? {
            revision: record.rulesRevision,
            periodSeconds: record.periodSeconds,
            ...(record.regulationRules !== null && {
              regulation: regulationRulesSchema.parse(record.regulationRules),
            }),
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
    // Private IDs are normalized to the legacy domain selector only in memory, never a User FK.
    playerUserId: record.externalPlayerId ?? record.playerUserId,
    incomingUserId: record.externalIncomingId ?? record.incomingUserId,
    ownGoal: record.ownGoal,
    assistUserId: record.externalAssistId ?? record.assistUserId,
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
  externalPlayerId: true,
  externalIncomingId: true,
  externalAssistId: true,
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
    private readonly privateFixtures = false,
    private readonly playEvents = false,
  ) {
    if ([teamGame, privateFixtures, playEvents].filter(Boolean).length > 1)
      throw new Error("Choose one Board context");
  }

  transaction<T>(work: (tx: FixtureTx) => Promise<T>): Promise<T> {
    const current = this.transactionScope.getStore();
    if (current) return work(current);
    return this.db.$transaction((tx) => {
      const resultWriter = this.finalizeResult;
      const fixture = fixtureTx(tx, this.teamGame, this.privateFixtures, this.playEvents);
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

  preMatchTeamRoster(matchId: string, actor: string, now: Date) {
    return (
      this.teamGame?.preMatch(this.db, matchId, actor, now) ??
      Promise.resolve({ lineup: [], ready: false })
    );
  }

  appointmentCandidates(teamIds: readonly string[]) {
    return readTeamRefereeCandidates(this.db, teamIds);
  }

  async listAssignments(officialUserId: string, cursor?: string) {
    const rows = await this.db.officiatingAssignment.findMany({
      where: {
        officialUserId,
        status: { in: OPEN_STATUSES },
        officiatingMatch: this.privateFixtures
          ? { privateFixture: { ownerUserId: officialUserId } }
          : this.teamGame
            ? { teamGameId: { not: null } }
            : this.playEvents
              ? { playEventId: { not: null } }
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
            privateFixtureId: true,
            playEventId: true,
            match: { select: { id: true, tournamentId: true } },
          },
        },
      },
    });
    const items: RefereeAssignmentRef[] = [];
    for (const row of rows.slice(0, 20)) {
      if (row.status !== "PENDING" && row.status !== "ACTIVE") continue;
      const board = row.officiatingMatch;
      if (board.match) {
        items.push({
          id: row.id,
          status: row.status,
          context: {
            type: "TOURNAMENT",
            tournamentId: board.match.tournamentId,
            matchId: board.match.id,
          },
        });
      } else if (board.privateFixtureId) {
        items.push({
          id: row.id,
          status: row.status,
          context: { type: "PRIVATE", fixtureId: board.privateFixtureId },
        });
      } else if (board.playEventId) {
        items.push({
          id: row.id,
          status: row.status,
          context: { type: "PLAY", eventId: board.playEventId },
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
      where: this.privateFixtures
        ? { privateFixtureId: tournamentMatchId }
        : this.teamGame
          ? { teamGameId: tournamentMatchId }
          : this.playEvents
            ? { playEventId: tournamentMatchId }
            : { tournamentMatchId },
    });
    const lineup = this.privateFixtures
      ? await privateLineup(this.db, tournamentMatchId)
      : this.teamGame
        ? await this.teamGame.lineup(this.db, tournamentMatchId)
        : this.playEvents
          ? await playLineup(this.db, tournamentMatchId)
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
        where: {
          officiatingMatchId: record.id,
          status: { in: OPEN_STATUSES },
        },
        select: {
          id: true,
          officialUserId: true,
          appointedByUserId: true,
          status: true,
        },
      }),
      this.db.officiatingEvent.findMany({
        where: { officiatingMatchId: record.id },
        orderBy: { revision: "asc" },
        select: EVENT_SELECT,
      }),
      this.db.officiatingReport.findUnique({
        where: { officiatingMatchId: record.id },
      }),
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

  async displayNames(
    userIds: readonly string[],
    privateFixtureId?: string,
  ): Promise<Map<string, string>> {
    if (!this.privateFixtures || !privateFixtureId) return displayNamesWith(this.db, userIds);
    const names = await displayNamesWith(
      this.db,
      userIds.filter((id) => !id.startsWith("external-")),
    );
    const players = await this.db.officiatingPrivateParticipant.findMany({
      where: { fixtureId: privateFixtureId, id: { in: [...userIds] } },
      select: { id: true, nickname: true, number: true },
    });
    for (const player of players) names.set(player.id, privateParticipantLabel(player));
    return names;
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

async function privateLineup(db: Db | Tx, fixtureId: string): Promise<LineupRow[]> {
  const rows = await db.officiatingPrivateParticipant.findMany({
    where: { fixtureId },
    orderBy: [{ side: "asc" }, { number: "asc" }],
    select: { id: true, side: true, role: true },
  });
  return rows.map((row) => ({
    userId: row.id,
    entryId: row.side,
    role: row.role,
  }));
}

async function readRefereeInvite(db: Db | Tx, inviteId: string): Promise<RefereeInviteRow | null> {
  const record = await db.officiatingRefereeInvite.findUnique({
    where: { id: inviteId },
    select: {
      id: true,
      handle: true,
      tokenHashes: true,
      createdByUserId: true,
      claimedByUserId: true,
      revokedAt: true,
      officiatingMatch: {
        select: { kickedOffAt: true, playEvent: { select: { id: true, startsAt: true } } },
      },
    },
  });
  const event = record?.officiatingMatch.playEvent;
  if (!record || !event) return null;
  const { officiatingMatch, ...invite } = record;
  return {
    ...invite,
    eventId: event.id,
    startsAt: event.startsAt,
    kickedOffAt: officiatingMatch.kickedOffAt,
  };
}

/** Invite reads that need no fixture lock: the public preview and the organizer's copy action. */
export function prismaRefereeInviteReader(database: PrismaClient) {
  return {
    find: (inviteId: string) => readRefereeInvite(database, inviteId),
    async openForEvent(eventId: string) {
      const open = await database.officiatingRefereeInvite.findFirst({
        where: { officiatingMatch: { playEventId: eventId }, claimedAt: null, revokedAt: null },
        select: { id: true },
      });
      return open ? readRefereeInvite(database, open.id) : null;
    },
    /** Keeps the 50 newest links; each stays valid until the invite ends. */
    async addTokenHash(inviteId: string, hash: string) {
      await database.$executeRaw`UPDATE "OfficiatingRefereeInvite" SET "tokenHashes" = (array_prepend(${hash}, "tokenHashes"))[1:50] WHERE id = ${inviteId}`;
    },
    organizes(eventId: string, userId: string) {
      return playOrganizer(database, eventId, userId, false);
    },
  };
}

/** Run from the Event creation transaction so a refused invitation rolls back the Event too. */
export async function appointRefereeOnPlayCreation(
  transaction: Tx,
  eventId: string,
  organizerId: string,
  target: { readonly mode: "SELF" } | { readonly mode: "USERNAME"; readonly username: string },
): Promise<void> {
  const tx = fixtureTx(transaction, undefined, false, true);
  const board = await tx.lockBoard(eventId, eventId);
  if (!(await tx.isFixtureOrganizer(eventId, organizerId))) {
    throw new OfficiatingError("OFFICIATING_FORBIDDEN", "Only the organizer may appoint a referee");
  }
  const expectedRevision = 0;
  if (board.revision !== expectedRevision) {
    throw new OfficiatingError("OFFICIATING_REVISION_CONFLICT", "The referee setup changed");
  }
  // A handle nobody holds yet is saved as an invite with the game; the organizer shares its link.
  if (target.mode === "USERNAME" && !(await tx.officialByUsername(target.username))) {
    await tx.createRefereeInvite(board.id, target.username, organizerId);
    return;
  }
  await writeRefereeAppointment(
    tx,
    board,
    organizerId,
    target.mode === "SELF"
      ? { mode: "SELF", expectedRevision }
      : { mode: "USERNAME", username: target.username, expectedRevision },
    new Date(),
  );
}

function fixtureTx(
  tx: Tx,
  teamGame?: TeamGameBoardContext,
  privateFixtures = false,
  playEvents = false,
): FixtureTx {
  let deviceCommandAt: Date | null = null;
  return {
    async isFixtureOrganizer(tournamentId, userId) {
      if (playEvents) return playOrganizer(tx, tournamentId, userId, true);
      return Boolean(
        await tx.tournament.findFirst({
          where: { id: tournamentId, organizerUserId: userId },
          select: { id: true },
        }),
      );
    },
    setDeviceCommandTime(at) {
      deviceCommandAt = at;
    },
    deviceCommandTime() {
      return deviceCommandAt;
    },
    async lockBoard(tournamentId, tournamentMatchId, allowSealedPlayRetry) {
      // Always lock the context owner first. TeamGame setup creates the board only after both coaches agree.
      if (privateFixtures) {
        await tx.$queryRaw`SELECT id FROM "OfficiatingPrivateFixture" WHERE id = ${tournamentMatchId} FOR UPDATE`;
      } else if (playEvents) {
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${tournamentMatchId} AND type = 'PLAY' FOR UPDATE`;
        const event = await tx.event.findFirst({
          where: {
            id: tournamentMatchId,
            type: "PLAY",
            OR: [
              { status: "PUBLISHED" },
              ...(allowSealedPlayRetry
                ? [{ status: "COMPLETED" as const, playOfficialResult: { isNot: null } }]
                : []),
            ],
          },
          select: { id: true },
        });
        if (!event)
          throw new OfficiatingError("OFFICIATING_FIXTURE_NOT_FOUND", "Active Play game not found");
      } else if (teamGame) await teamGame.lock(tx, tournamentMatchId);
      else await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${tournamentId} FOR UPDATE`;
      const created = privateFixtures
        ? await tx.officiatingMatch.findUnique({
            where: { privateFixtureId: tournamentMatchId },
            select: { id: true },
          })
        : teamGame
          ? await tx.officiatingMatch.findUnique({
              where: { teamGameId: tournamentMatchId },
              select: { id: true },
            })
          : playEvents
            ? await tx.officiatingMatch.upsert({
                where: { playEventId: tournamentMatchId },
                create: { playEventId: tournamentMatchId },
                update: {},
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
      const record = await tx.officiatingMatch.findUniqueOrThrow({
        where: { id: created.id },
      });
      return toBoard(record);
    },
    ...(!playEvents &&
      !privateFixtures &&
      !teamGame && {
        async tournamentKickoffFixture(tournamentId: string, matchId: string) {
          const match = await tx.tournamentMatch.findFirst({
            where: { id: matchId, tournamentId },
            select: {
              homeEntryId: true,
              awayEntryId: true,
              completedAt: true,
              tournament: { select: { status: true, extraTimeRules: true } },
            },
          });
          return {
            ready: Boolean(
              match && !match.completedAt && match.tournament.status === "IN_PROGRESS",
            ),
            home: match?.homeEntryId ?? null,
            away: match?.awayEntryId ?? null,
            ...(match?.tournament.extraTimeRules != null && {
              extraTime: extraTimeRulesSchema.parse(match.tournament.extraTimeRules),
            }),
          };
        },
      }),
    async frozenLineup(tournamentMatchId) {
      if (privateFixtures) return privateLineup(tx, tournamentMatchId);
      if (teamGame) return teamGame.lineup(tx, tournamentMatchId);
      if (playEvents) return playLineup(tx, tournamentMatchId);
      return tx.tournamentMatchLineup.findMany({
        where: { matchId: tournamentMatchId },
        select: { userId: true, entryId: true, role: true },
      });
    },
    ...(playEvents && {
      async prepareKickoff(eventId: string) {
        const lineup = await playLineup(tx, eventId);
        await tx.officiatingMatch.update({
          where: { playEventId: eventId },
          data: { playFrozenLineup: lineup.map((row) => ({ ...row })) },
        });
        return lineup;
      },
    }),
    ...(privateFixtures && {
      async prepareKickoff(fixtureId: string, actor: string) {
        const fixture = await tx.officiatingPrivateFixture.findUnique({
          where: { id: fixtureId },
          select: {
            ownerUserId: true,
            consentedAt: true,
            completedAt: true,
            owner: { select: { identities: true } },
          },
        });
        if (
          !fixture ||
          fixture.ownerUserId !== actor ||
          fixture.completedAt ||
          !fixture.consentedAt ||
          !fixture.owner.identities.includes("REFEREE")
        )
          throw new OfficiatingError(
            "OFFICIATING_NOT_READY",
            "Private fixture requires its registered referee and consent",
          );
        return privateLineup(tx, fixtureId);
      },
    }),
    ...(teamGame && {
      prepareKickoff: (gameId: string, actor: string, now: Date) =>
        teamGame.kickoff(tx, gameId, actor, now),
      assertReviewer: (gameId: string, actor: string) => teamGame.assertReviewer(tx, gameId, actor),
      releaseDeclinedAppointment: (gameId: string) =>
        teamGame.releaseDeclinedAppointment(tx, gameId),
    }),
    async saveBoard(boardId, patch) {
      // Persist the frozen rule snapshot alongside the clock in the same write.
      const { rules, shootoutLedger, preparation, ...rest } = patch;
      const data = {
        ...rest,
        ...(preparation !== undefined && { preparation: preparation ?? Prisma.DbNull }),
        ...(shootoutLedger !== undefined && {
          shootoutLedger: shootoutLedger ?? Prisma.DbNull,
        }),
        ...(rules !== undefined
          ? {
              rulesRevision: rules?.revision ?? null,
              periodSeconds: rules?.periodSeconds ?? null,
              extraTimeRules: rules?.extraTime ?? Prisma.DbNull,
              regulationRules: rules?.regulation ?? Prisma.DbNull,
            }
          : {}),
      };
      const record = await tx.officiatingMatch.update({
        where: { id: boardId },
        data,
      });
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
        select: {
          id: true,
          officialUserId: true,
          appointedByUserId: true,
          status: true,
        },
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
        select: {
          id: true,
          officialUserId: true,
          appointedByUserId: true,
          status: true,
        },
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
        where: {
          officiatingMatchId_commandKey: {
            officiatingMatchId: boardId,
            commandKey,
          },
        },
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
          playerUserId: privateFixtures ? null : event.playerUserId,
          incomingUserId: privateFixtures ? null : event.incomingUserId,
          ownGoal: event.ownGoal ?? false,
          assistUserId: privateFixtures ? null : (event.assistUserId ?? null),
          externalPlayerId: privateFixtures ? event.playerUserId : null,
          externalIncomingId: privateFixtures ? event.incomingUserId : null,
          externalAssistId: privateFixtures ? (event.assistUserId ?? null) : null,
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
        where: {
          username,
          refereeDirectoryOptIn: true,
          user: { identities: { has: "REFEREE" } },
        },
        select: { userId: true },
      });
      return presentation?.userId ?? null;
    },
    async createRefereeInvite(boardId, handle, organizerId) {
      await tx.officiatingRefereeInvite.create({
        data: { officiatingMatchId: boardId, handle, createdByUserId: organizerId },
      });
    },
    async findRefereeInvite(inviteId) {
      return readRefereeInvite(tx, inviteId);
    },
    async claimRefereeInvite(inviteId, userId, now) {
      await tx.officiatingRefereeInvite.update({
        where: { id: inviteId },
        data: { claimedByUserId: userId, claimedAt: now },
      });
    },
    async revokeOpenRefereeInvites(boardId, now) {
      const { count } = await tx.officiatingRefereeInvite.updateMany({
        where: { officiatingMatchId: boardId, claimedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      return count;
    },
    async officialByUsername(username) {
      const presentation = await tx.userPresentation.findUnique({
        where: { username },
        select: { userId: true },
      });
      return presentation?.userId ?? null;
    },
    async officialEligibility(userId) {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          sanctionsReceived: {
            where: {
              actionType: "ACCOUNT_DISABLED",
              clearedAt: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (!user) return "MISSING";
      if (user.sanctionsReceived.length) return "INELIGIBLE";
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
      const record = await tx.officiatingMatch.findUnique({
        where: { teamGameId: gameId },
      });
      return record
        ? {
            board: toBoard(record),
            report: await boardData.findReport(record.id),
          }
        : null;
    },
    async updateAppointment(gameId: string, refereeId: string | null, actor: string, now: Date) {
      const current = await tx.officiatingMatch.findUnique({
        where: { teamGameId: gameId },
      });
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
    resolveUsername(username: string) {
      return boardData.officialByUsername(username);
    },
    eligible(userId: string) {
      return boardData.officialEligibility(userId);
    },
  };
}
