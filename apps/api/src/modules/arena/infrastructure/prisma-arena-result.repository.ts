import type { ArenaDisputeResolution } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type {
  ArenaDisputeRecord,
  ArenaResultReport,
  ArenaResultRepository,
} from "../application/arena-result.repository.js";
import {
  challengeInclude,
  lockActiveEnrollments,
  mapChallenge,
  notify,
} from "./prisma-arena-challenge.repository.js";

/** How long a lone report waits for the other athlete. */
const REPORT_WAIT_MS = 24 * 60 * 60 * 1000;
const DISPUTE_PAGE = 100;
/** Every change to one challenge's result waits its turn on the challenge row. */
const lockChallenge = (tx: Prisma.TransactionClient, id: string) =>
  tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ArenaChallenge" WHERE "id" = ${id} FOR UPDATE`);

export class PrismaArenaResultRepository implements ArenaResultRepository {
  constructor(
    private readonly database: PrismaClient,
    private readonly audit: AuditWriter,
  ) {}

  async report(input: ArenaResultReport) {
    const { challengeId, actorUserId, now } = input;
    return this.database.$transaction(async (tx) => {
      await lockChallenge(tx, challengeId);
      const current = await tx.arenaChallenge.findUnique({
        where: { id: challengeId },
        include: { resultProposals: { orderBy: { revision: "desc" } } },
      });
      if (!current) return null;
      const athletes = [current.challengerUserId, current.challengedUserId];
      if (
        !athletes.includes(actorUserId) ||
        (current.voteClosesAt && !current.voteSettledAt) ||
        (current.status !== "ACCEPTED" && current.status !== "RESULT_PENDING")
      ) {
        return null;
      }
      const sport = current.sport as AthletesSport;
      if ((await lockActiveEnrollments(tx, athletes, sport)).length !== 2) return null;

      const waiting = current.resultProposals.find(
        ({ status }) => status === "PENDING_CONFIRMATION",
      );
      const theirs = waiting && waiting.submittedByUserId !== actorUserId ? waiting : null;
      const agrees =
        theirs?.challengerScore === input.challengerScore &&
        theirs.challengedScore === input.challengedScore;
      if (waiting && !theirs) {
        await tx.arenaChallengeResultProposal.update({
          where: { id: waiting.id },
          data: { status: "SUPERSEDED" },
        });
      }
      await tx.arenaChallengeResultProposal.create({
        data: {
          challengeId,
          revision: (current.resultProposals[0]?.revision ?? 0) + 1,
          submittedByUserId: actorUserId,
          challengerScore: input.challengerScore,
          challengedScore: input.challengedScore,
          proofObjectKey: input.proofObjectKey,
          proofContentType: input.proofContentType,
          status: !theirs ? "PENDING_CONFIRMATION" : agrees ? "SUPERSEDED" : "DISPUTED",
        },
      });
      if (theirs) {
        await tx.arenaChallengeResultProposal.update({
          where: { id: theirs.id },
          data: {
            status: agrees ? "CONFIRMED" : "DISPUTED",
            respondedByUserId: actorUserId,
            respondedAt: now,
          },
        });
      }
      await tx.arenaChallenge.update({
        where: { id: challengeId },
        data: !theirs
          ? {
              status: "RESULT_PENDING",
              // A correction does not restart the other athlete's time.
              resultDueAt: current.resultDueAt ?? new Date(now.getTime() + REPORT_WAIT_MS),
              updatedAt: now,
            }
          : agrees
            ? {
                status: "COMPLETED",
                resolution: "MATCHED_REPORTS",
                resolvedAt: now,
                resultDueAt: null,
                updatedAt: now,
              }
            : { status: "DISPUTED", resultDueAt: null, updatedAt: now },
      });
      await notify(tx, {
        type: !theirs
          ? "ARENA_RESULT_PROPOSED"
          : agrees
            ? "ARENA_RESULT_CONFIRMED"
            : "ARENA_RESULT_DISPUTED",
        challengeId,
        recipientUserId: athletes.find((id) => id !== actorUserId)!,
        actorUserId,
        occurredAt: now,
      });
      const row = await tx.arenaChallenge.findUnique({
        where: { id: challengeId },
        include: challengeInclude,
      });
      return row ? mapChallenge(row) : null;
    });
  }

  async listDisputes(): Promise<ArenaDisputeRecord[]> {
    const rows = await this.database.arenaChallenge.findMany({
      where: { status: "DISPUTED" },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      take: DISPUTE_PAGE,
      include: {
        resultProposals: { where: { status: "DISPUTED" }, orderBy: { revision: "asc" } },
      },
    });
    return rows.map((row) => ({
      challengeId: row.id,
      ruleSet: row.ruleSet,
      amount: row.amount,
      challengerUserId: row.challengerUserId,
      challengedUserId: row.challengedUserId,
      reports: row.resultProposals,
    }));
  }

  async findProof(challengeId: string, revision: number) {
    const report = await this.database.arenaChallengeResultProposal.findUnique({
      where: { challengeId_revision: { challengeId, revision } },
      select: { proofObjectKey: true },
    });
    return report?.proofObjectKey ?? null;
  }

  async resolveDispute(input: {
    challengeId: string;
    adminUserId: string;
    resolution: ArenaDisputeResolution;
    now: Date;
  }) {
    const { challengeId, adminUserId, resolution, now } = input;
    return this.database.$transaction(async (tx) => {
      await lockChallenge(tx, challengeId);
      const current = await tx.arenaChallenge.findUnique({
        where: { id: challengeId },
        select: { status: true, challengerUserId: true, challengedUserId: true },
      });
      if (current?.status !== "DISPUTED") return false;
      const accepted = resolution.decision === "ACCEPT_REPORT";
      if (accepted) {
        const changed = await tx.arenaChallengeResultProposal.updateMany({
          where: { challengeId, revision: resolution.revision, status: "DISPUTED" },
          data: { status: "CONFIRMED", respondedAt: now },
        });
        if (changed.count !== 1) return false;
      }
      await tx.arenaChallenge.update({
        where: { id: challengeId },
        data: {
          status: accepted ? "COMPLETED" : "CANCELLED",
          resolution: accepted ? "ADMIN_ACCEPTED_REPORT" : "ADMIN_VOID",
          resolvedAt: now,
          moderatorNotes: resolution.moderatorNotes,
          updatedAt: now,
        },
      });
      for (const recipientUserId of [current.challengerUserId, current.challengedUserId]) {
        await notify(tx, {
          type: accepted ? "ARENA_RESULT_CONFIRMED" : "ARENA_CHALLENGE_CANCELLED",
          challengeId,
          recipientUserId,
          actorUserId: null,
          occurredAt: now,
        });
      }
      await this.audit.writeInTransaction(
        {
          actorUserId: adminUserId,
          action: accepted ? "ARENA_DISPUTE_RESOLVED" : "ARENA_DISPUTE_VOIDED",
          entityType: "ArenaChallenge",
          entityId: challengeId,
          metadata: { ...resolution },
        },
        tx,
      );
      return true;
    });
  }
}
