import type {
  RefereeFixture,
  RefereeFixturePort,
} from "../modules/officiating/application/referee-board.store.js";
import type { OfficialResultWriter } from "../modules/officiating/application/official-result-writer.js";
import type { TournamentService } from "../modules/tournaments/application/tournament.service.js";
import { TournamentError } from "../modules/tournaments/domain/tournament-error.js";
import { PrismaFixtureOfficiationGuard } from "../modules/officiating/infrastructure/prisma-fixture-officiation-guard.js";

/** Composition only: Tournament's port, implemented by Officiating's infrastructure. */
export function fixtureOfficiationGuard(): PrismaFixtureOfficiationGuard {
  return new PrismaFixtureOfficiationGuard();
}

/**
 * Composition only: Officiating writes a confirmed result into Tournament through the Tournament service. Tournament
 * applies the result, advances the bracket and projects the confirmed facts in its own transaction.
 */
export function tournamentOfficialResultWriter(
  tournaments: TournamentService,
): OfficialResultWriter {
  return {
    async apply(input) {
      if (input.context.type !== "TOURNAMENT") throw new Error("Invalid Tournament result target");
      await tournaments.applyOfficialResult({
        tournamentId: input.context.tournamentId,
        matchId: input.context.matchId,
        result: { homeScore: input.homeScore, awayScore: input.awayScore },
        reportRef: input.reportRef,
        recordedByUserId: input.recordedByUserId,
        facts: input.facts,
      });
    },
    isRefusal: (error) => error instanceof TournamentError,
  };
}

/**
 * Composition only: connects the Referee Board to Tournament's own fixture read. Tournament keeps identity,
 * visibility and result authority; the Board receives just the facts it needs for authority checks and display.
 */
export function tournamentRefereeFixturePort(tournaments: TournamentService): RefereeFixturePort {
  return {
    async load(viewerUserId, tournamentId, tournamentMatchId): Promise<RefereeFixture | null> {
      let detail;
      try {
        detail = await tournaments.detail(viewerUserId, tournamentId);
      } catch (error) {
        if (error instanceof TournamentError && error.code === "TOURNAMENT_NOT_FOUND") return null;
        throw error;
      }
      const match = detail.matches.find((candidate) => candidate.id === tournamentMatchId);
      if (!match) return null;
      const home = detail.entries.find((entry) => entry.id === match.homeEntryId) ?? null;
      const away = detail.entries.find((entry) => entry.id === match.awayEntryId) ?? null;
      return {
        tournamentId: detail.id,
        competition: detail.competition,
        extraTime: detail.extraTime,
        tournamentMatchId: match.id,
        tournamentStatus: detail.status,
        isOrganizer: detail.isOrganizer,
        homeEntryId: match.homeEntryId,
        awayEntryId: match.awayEntryId,
        homeName: home?.team?.name ?? null,
        awayName: away?.team?.name ?? null,
        homeTeamId: home?.team?.id ?? null,
        awayTeamId: away?.team?.id ?? null,
        homeBadgeUrl: home?.team?.badgeUrl ?? null,
        awayBadgeUrl: away?.team?.badgeUrl ?? null,
        scheduledAt: match.scheduledAt ? new Date(match.scheduledAt) : null,
        venueLabel: match.venueLabel,
        completed: match.completedAt !== null,
      };
    },
  };
}
