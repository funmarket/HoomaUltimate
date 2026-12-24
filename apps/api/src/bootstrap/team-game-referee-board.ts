import { readTeamRefereeCandidates } from "../modules/officiating/infrastructure/prisma-referee-roster.reader.js";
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
            inReview: state.board.reviewDeadlineAt !== null,
            reportStatus: state.report?.status ?? null,
          }
        );
      },
      async eligible(tx, userId) {
        return (await teamGameBoardCommands(tx).eligible(userId)) === "ELIGIBLE";
      },
      resolveUsername: (tx, username) => teamGameBoardCommands(tx).resolveUsername(username),
      candidates: (teamIds) => readTeamRefereeCandidates(database, teamIds),
      appoint: (tx, gameId, referee, actor, instant) =>
        teamGameBoardCommands(tx).updateAppointment(gameId, referee, actor, instant),
    },
    enabled,
    now,
  );
  const teamResults = new PrismaTeamGameOfficialResultWriter(database);
  const toTeamResult = ({
    context,
    facts,
    shootout,
    ...input
  }: Parameters<OfficialResultWriter["apply"]>[0]) => {
    if (context.type !== "TEAM_GAME" || shootout) throw new Error("Invalid TeamGame result target");
    return {
      ...input,
      gameId: context.gameId,
      facts: facts.map(({ teamEntryId, ...fact }) => {
        if (teamEntryId !== null && teamEntryId !== "HOME" && teamEntryId !== "AWAY")
          throw new Error("Invalid frozen TeamGame side");
        return { ...fact, side: teamEntryId as "HOME" | "AWAY" | null };
      }),
    };
  };
  const results: OfficialResultWriter = {
    async apply(input) {
      await teamResults.record(toTeamResult(input));
    },
    isRefusal: (error) => error instanceof TeamError,
  };
  const store = new PrismaRefereeBoardStore(
    database,
    {
      lock: (tx, gameId) => teams.lockBoardOwner(tx, gameId),
      lineup: (tx, gameId) => teams.lineup(tx, gameId),
      kickoff: (tx, gameId, official) => teams.freezeAtKickoff(tx, gameId, official),
      preMatch: (db, gameId, actor) => teams.preMatch(db, gameId, actor),
      assertReviewer: (tx, gameId, actor) => teams.assertReviewer(tx, gameId, actor),
      releaseDeclinedAppointment: (tx, gameId) => teams.releaseDeclinedAppointment(tx, gameId),
    },
    async (tx, input) => {
      await teamResults.finalizeInTransaction(tx, toTeamResult(input));
    },
  );
  const service = new RefereeBoardService(
    store,
    {
      async load(viewer, _owner, gameId) {
        // Team games stay with their teams: a signed-out spectator has no fixture here.
        const fixture = viewer === null ? null : await teams.fixture(viewer, gameId);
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
          venueLabel: game.place?.name ?? game.venueName ?? game.address,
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
  return { service, teams, store };
}
