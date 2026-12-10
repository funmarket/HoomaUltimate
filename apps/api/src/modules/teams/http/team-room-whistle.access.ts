import { AppError } from "../../../http/errors/app-error.js";
import type { TeamRoomWhistleAuthorizer } from "../../whistle/application/team-room-whistle.authorizer.js";
import { TeamDisciplineError } from "../application/team-discipline.error.js";
import type { TeamDisciplineService } from "../application/team-discipline.service.js";

/**
 * Adapts Team Room enforcement (Teams-owned, includes the Team-scoped Red suspension) to the narrow
 * Whistle port, mapping the Teams application error to the API error at the transport boundary.
 */
export function createTeamRoomWhistleAccess(
  discipline: Pick<TeamDisciplineService, "requireTeamRoomAccess">,
): TeamRoomWhistleAuthorizer {
  return {
    async requireTeamRoomAccess(userId, teamId) {
      try {
        await discipline.requireTeamRoomAccess(userId, teamId);
      } catch (error) {
        if (error instanceof TeamDisciplineError)
          throw new AppError(error.statusCode, error.code, error.message);
        throw error;
      }
    },
  };
}
