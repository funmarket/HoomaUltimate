import type { PrismaClient } from "@hooma/database";
import { PrismaRefereeRosterReader } from "../modules/officiating/infrastructure/prisma-referee-roster.reader.js";
import type { TournamentTeams } from "../modules/tournaments/application/tournament.service.js";

/**
 * Composition only. Teams keeps membership and management authority; Tournament reads them through this port.
 * Active membership comes from the read-only roster projection until Teams publishes its own read.
 */
export function tournamentTeamsPort(
  teams: Pick<
    TournamentTeams,
    "canManageTeamEvents" | "publicIdentities" | "publicTeamIdsInCountry"
  >,
  database: PrismaClient,
): TournamentTeams {
  const roster = new PrismaRefereeRosterReader(database);
  return {
    canManageTeamEvents: (teamId, userId) => teams.canManageTeamEvents(teamId, userId),
    publicTeamIdsInCountry: (country) => teams.publicTeamIdsInCountry(country),
    publicIdentities: (teamIds) => teams.publicIdentities(teamIds),
    activeMemberIds: (teamId) => roster.activePlayerIds(teamId),
  };
}
