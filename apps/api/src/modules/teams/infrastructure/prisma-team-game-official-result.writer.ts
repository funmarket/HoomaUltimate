import type { Prisma, PrismaClient } from "@hooma/database";
import { frozenTeamGameRoster } from "./team-game-officiating-roster.js";
import { TeamError } from "../domain/team-error.js";
import type {
  TeamGameOfficialFactInput,
  TeamGameOfficialResultInput,
  TeamGameOfficialResultOutcome,
  TeamGameOfficialResultWriter,
} from "../application/team-game-official-result.writer.js";

type StoredFact = {
  userId: string;
  role: string;
  side: string | null;
  appearance: boolean;
  goals: number;
  assists: number;
  playingSeconds: number | null;
  yellowCards: number;
  redCards: number;
  fouls: number;
};

/** A stable, order-independent description of a set of facts, so a replay is compared on every field. */
function factSignature(
  facts: readonly TeamGameOfficialFactInput[] | readonly StoredFact[],
): string {
  return facts
    .map(
      (fact) =>
        `${fact.userId}|${fact.role}|${fact.side ?? ""}|${fact.appearance}|${fact.goals}|${fact.assists ?? 0}|${fact.playingSeconds ?? ""}|${fact.yellowCards}|${fact.redCards}|${fact.fouls}`,
    )
    .sort()
    .join("\n");
}

/**
 * Writes a TeamGame's official result in one transaction that first locks the game row, the lock every TeamGame write
 * takes. The report reference identifies one confirmed report. A replay of that report is compared on its score and on
 * every fact; only an identical replay returns REPLAYED. Corrections are not authorized yet, so a game with a recorded
 * result refuses any other report. Every player fact must name an active participant on the side the fact states.
 */
export class PrismaTeamGameOfficialResultWriter implements TeamGameOfficialResultWriter {
  constructor(private readonly db: PrismaClient) {}

  record(input: TeamGameOfficialResultInput): Promise<TeamGameOfficialResultOutcome> {
    return this.db.$transaction((tx) => this.recordInTransaction(tx, input));
  }

  async finalizeInTransaction(
    tx: Prisma.TransactionClient,
    input: TeamGameOfficialResultInput,
  ): Promise<void> {
    await this.recordInTransaction(tx, input);
    await tx.teamGame.updateMany({
      where: {
        id: input.gameId,
        status: "CONFIRMED",
        officialResults: { some: { reportRef: input.reportRef } },
      },
      data: { status: "COMPLETED" },
    });
  }

  private async recordInTransaction(
    tx: Prisma.TransactionClient,
    input: TeamGameOfficialResultInput,
  ): Promise<TeamGameOfficialResultOutcome> {
    const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT "status"::text AS "status" FROM "TeamGame" WHERE "id" = ${input.gameId} FOR UPDATE`;
    const game = locked[0];
    if (!game) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Team game not found");

    // The report reference is global: the same report can never produce a second result, for this game or another.
    const sameReport = await tx.teamGameOfficialResult.findUnique({
      where: { reportRef: input.reportRef },
      include: { facts: true },
    });
    if (sameReport) {
      if (sameReport.gameId !== input.gameId) {
        throw new TeamError(
          409,
          "TEAM_GAME_REPORT_REFERENCE_USED",
          "This report already produced a result",
        );
      }
      const identical =
        sameReport.homeScore === input.homeScore &&
        sameReport.awayScore === input.awayScore &&
        factSignature(sameReport.facts) === factSignature(input.facts);
      if (!identical) {
        throw new TeamError(
          409,
          "TEAM_GAME_RESULT_REPLAY_MISMATCH",
          "This report was already recorded with different content",
        );
      }
      return "REPLAYED" as const;
    }

    // Append-only: a game with a recorded result takes no other report until a correction is authorized.
    const recorded = await tx.teamGameOfficialResult.findFirst({
      where: { gameId: input.gameId },
      select: { id: true },
    });
    if (recorded) {
      throw new TeamError(
        409,
        "TEAM_GAME_RESULT_ALREADY_RECORDED",
        "This game already has an official result; a correction is not available",
      );
    }
    if (game.status !== "CONFIRMED") {
      throw new TeamError(
        409,
        "TEAM_GAME_NOT_CONFIRMED",
        "Only a confirmed game takes an official result",
      );
    }

    const playerIds = input.facts
      .filter((fact) => fact.role === "PLAYER")
      .map((fact) => fact.userId);
    const agreement = await tx.teamGameOfficiatingAgreement.findUnique({
      where: { gameId: input.gameId },
      select: { frozenRoster: true },
    });
    const participants = agreement?.frozenRoster
      ? frozenTeamGameRoster(agreement.frozenRoster)
      : await tx.teamGameParticipant.findMany({
          where: { gameId: input.gameId, removedAt: null, userId: { in: playerIds } },
          select: { userId: true, side: true },
        });
    const sideOf = new Map(participants.map((row) => [row.userId, row.side]));
    for (const fact of input.facts) {
      if (fact.role !== "PLAYER") continue;
      if (!fact.side || sideOf.get(fact.userId) !== fact.side) {
        throw new TeamError(
          422,
          "TEAM_GAME_FACT_NOT_PARTICIPANT",
          "A player fact must name an active participant of this game on the side they featured for",
        );
      }
    }

    await tx.teamGameOfficialResult.create({
      data: {
        gameId: input.gameId,
        revision: 1,
        reportRef: input.reportRef,
        homeScore: input.homeScore,
        awayScore: input.awayScore,
        recordedByUserId: input.recordedByUserId,
        facts: {
          create: input.facts.map((fact) => ({
            userId: fact.userId,
            role: fact.role,
            side: fact.side,
            appearance: fact.appearance,
            goals: fact.goals,
            assists: fact.assists ?? 0,
            playingSeconds: fact.playingSeconds ?? null,
            yellowCards: fact.yellowCards,
            redCards: fact.redCards,
            fouls: fact.fouls,
          })),
        },
      },
    });
    return "RECORDED";
  }
}
