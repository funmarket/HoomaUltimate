import type { PrismaClient } from "@hooma/database";
import type {
  AssignmentRow,
  AssignmentStatus,
  BoardRow,
  EventRow,
  FixtureTx,
  NewEvent,
  RefereeBoardStore,
} from "../application/referee-board.store.js";

type Db = PrismaClient;
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

type BoardRecord = {
  id: string;
  tournamentMatchId: string;
  enabled: boolean;
  phase: BoardRow["phase"];
  periodStartedAt: Date | null;
  elapsedBeforePeriodSeconds: number;
  kickedOffAt: Date | null;
  stoppageStartedAt: Date | null;
  stoppageSeconds: number;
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

function toBoard(record: BoardRecord): BoardRow {
  return {
    id: record.id,
    tournamentMatchId: record.tournamentMatchId,
    enabled: record.enabled,
    phase: record.phase,
    periodStartedAt: record.periodStartedAt,
    elapsedBeforePeriodSeconds: record.elapsedBeforePeriodSeconds,
    kickedOffAt: record.kickedOffAt,
    stoppageStartedAt: record.stoppageStartedAt,
    stoppageSeconds: record.stoppageSeconds,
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
    if (!record) return { board: null, open: null, events: [] };
    const [assignment, events] = await Promise.all([
      this.db.officiatingAssignment.findFirst({
        where: { officiatingMatchId: record.id, status: { in: OPEN_STATUSES } },
        select: { id: true, officialUserId: true, appointedByUserId: true, status: true },
      }),
      this.db.officiatingEvent.findMany({
        where: { officiatingMatchId: record.id },
        orderBy: { revision: "asc" },
        select: EVENT_SELECT,
      }),
    ]);
    return {
      board: toBoard(record),
      open: assignment ? toAssignment(assignment) : null,
      events: events.map(toEvent),
    };
  }

  async displayNames(userIds: readonly string[]): Promise<Map<string, string>> {
    return displayNamesWith(this.db, userIds);
  }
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

function fixtureTx(tx: Tx): FixtureTx {
  return {
    async lockBoard(tournamentMatchId) {
      const record = await tx.officiatingMatch.upsert({
        where: { tournamentMatchId },
        create: { tournamentMatchId },
        update: {},
      });
      // Serialises every command on this fixture until the transaction ends.
      await tx.$queryRaw`SELECT id FROM "OfficiatingMatch" WHERE id = ${record.id} FOR UPDATE`;
      return toBoard(record);
    },
    async saveBoard(boardId, patch) {
      const record = await tx.officiatingMatch.update({ where: { id: boardId }, data: patch });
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
    async listEvents(boardId) {
      const records = await tx.officiatingEvent.findMany({
        where: { officiatingMatchId: boardId },
        orderBy: { revision: "asc" },
        select: EVENT_SELECT,
      });
      return records.map(toEvent);
    },
    async userExists(userId) {
      return (await tx.user.count({ where: { id: userId } })) > 0;
    },
    async displayNames(userIds) {
      return displayNamesWith(tx, userIds);
    },
  };
}
