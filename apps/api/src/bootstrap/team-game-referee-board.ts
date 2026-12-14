import type { PrismaClient } from "@hooma/database";
import type { OfficialResultWriter } from "../modules/officiating/application/official-result-writer.js";
import { RefereeBoardService } from "../modules/officiating/application/referee-board.service.js";
import {
  PrismaRefereeBoardStore,
  teamGameBoardCommands,
} from "../modules/officiating/infrastructure/prisma-referee-board.store.js";
import { PrismaTeamGameOfficiating } from "../modules/teams/infrastructure/prisma-team-game-officiating.js";
import { PrismaTeamGameOfficialResultWriter } from "../modules/teams/infrastructure/prisma-team-game-official-result.writer.js";
import { TeamError } from "../modules/teams/domain/team-error.js";

export function teamGameRefereeBoard(
  database: PrismaClient,
  enabled: boolean,
  now = () => new Date(),
) {
  const teams = new PrismaTeamGameOfficiating(
    database,
    {
      async snapshot(tx, gameId) {
        const state = await teamGameBoardCommands(tx).state(gameId);
        return (
          state && {
            started: state.board.kickedOffAt !== null,
            reportStatus: state.report?.status ?? null,
          }
        );
      },
      async eligible(tx, userId) {
        return (await teamGameBoardCommands(tx).eligible(userId)) === "ELIGIBLE";
      },
      appoint: (tx, gameId, referee, actor, instant) =>
        teamGameBoardCommands(tx).updateAppointment(gameId, referee, actor, instant),
    },
    enabled,
    now,
  );
  const teamResults = new PrismaTeamGameOfficialResultWriter(database);
  const results: OfficialResultWriter = {
    async apply({ context, facts, ...input }) {
      if (context.type !== "TEAM_GAME") throw new Error("Invalid TeamGame result target");
      await teamResults.record({
        ...input,
        gameId: context.gameId,
        facts: facts.map(({ teamEntryId, ...fact }) => {
          if (teamEntryId !== null && teamEntryId !== "HOME" && teamEntryId !== "AWAY")
            throw new Error("Invalid frozen TeamGame side");
          return { ...fact, side: teamEntryId };
        }),
      });
    },
    isRefusal: (error) => error instanceof TeamError,
  };
  const service = new RefereeBoardService(
    new PrismaRefereeBoardStore(database, {
      lock: (tx, gameId) => teams.lockBoardOwner(tx, gameId),
      lineup: (tx, gameId) => teams.lineup(tx, gameId),
      kickoff: (tx, gameId, official, instant) =>
        teams.freezeAtKickoff(tx, gameId, official, instant),
      assertReviewer: (tx, gameId, actor) => teams.assertReviewer(tx, gameId, actor),
      releaseDeclinedAppointment: (tx, gameId) => teams.releaseDeclinedAppointment(tx, gameId),
    }),
    {
      async load(viewer, _owner, gameId) {
        const fixture = await teams.fixture(viewer, gameId);
        if (!fixture) return null;
        const { game, reviewer } = fixture;
        return {
          tournamentId: null,
          tournamentMatchId: null,
          tournamentStatus: null,
          teamGameId: game.id,
          abandonedAt: game.officiatingAgreement?.abandonedAt ?? null,
          isOrganizer: reviewer,
          homeEntryId: "HOME",
          awayEntryId: "AWAY",
          homeName: game.homeTeam.name,
          awayName: game.awayTeam.name,
          homeTeamId: game.homeTeamId,
          awayTeamId: game.awayTeamId,
          homeBadgeUrl: game.homeTeam.badgeUrl,
          awayBadgeUrl: game.awayTeam.badgeUrl,
          scheduledAt: game.scheduledAt,
          venueLabel: game.venueName,
          completed:
            game.status === "COMPLETED" ||
            game.status === "ABANDONED" ||
            game.status === "CANCELLED",
        };
      },
    },
    now,
    { enabled, results },
  );
  return { service, teams };
}
