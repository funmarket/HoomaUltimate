import type {
  RefereeFixture,
  RefereeFixturePort,
} from "../modules/officiating/application/referee-board.store.js";
import type { TournamentService } from "../modules/tournaments/application/tournament.service.js";
import { TournamentError } from "../modules/tournaments/domain/tournament-error.js";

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
