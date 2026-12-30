import { trackedTeamGameReport, type Prisma } from "@hooma/database";
import type { TeamGameUnofficialState } from "@hooma/contracts/team-games";
import { TeamError } from "../domain/team-error.js";
import { coachedSides } from "./team-game-officiating-roster.js";

export async function readUnofficialResult(
  tx: Prisma.TransactionClient,
  gameId: string,
  actorId: string,
  now: Date,
) {
  const game = await tx.teamGame.findUnique({
    where: { id: gameId },
    select: {
      kind: true,
      status: true,
      scheduledAt: true,
      homeTeamId: true,
      awayTeamId: true,
      challenge: { select: { status: true } },
      unofficialResult: true,
      officialResults: { take: 1, select: { gameId: true } },
      officiatingAgreement: {
        select: { frozenRoster: true, homeApprovedBy: true, awayApprovedBy: true },
      },
    },
  });
  if (
    !game ||
    game.kind !== "CHALLENGE" ||
    game.challenge?.status !== "ACCEPTED" ||
    game.homeTeamId === game.awayTeamId
  ) {
    throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Challenge match not found");
  }
  const sides = await coachedSides(tx, game, actorId);
  const side = sides.length === 1 ? sides[0] : undefined;
  const proposal = game.unofficialResult;
  const agreement = game.officiatingAgreement;
  // An old, elapsed fixture can already be COMPLETED without any recorded score.
  const open = Boolean(
    side &&
    !proposal?.confirmedAt &&
    game.scheduledAt &&
    game.scheduledAt <= now &&
    (game.status === "CONFIRMED" || game.status === "COMPLETED") &&
    !game.officialResults.length &&
    !agreement?.frozenRoster &&
    !agreement?.homeApprovedBy &&
    !agreement?.awayApprovedBy &&
    !(await trackedTeamGameReport(tx, gameId)),
  );
  const visible = proposal && (proposal.confirmedAt || open) ? proposal : null;
  const state: TeamGameUnofficialState = {
    revision: visible?.revision ?? 0,
    score: visible ? { home: visible.homeScore, away: visible.awayScore } : null,
    confirmed: Boolean(visible?.confirmedAt),
    canPropose: open,
    canConfirm: Boolean(
      open && proposal && proposal.proposedBySide !== side && proposal.proposedByUserId !== actorId,
    ),
  };
  return { state, side };
}
