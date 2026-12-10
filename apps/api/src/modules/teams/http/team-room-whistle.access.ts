import type { TeamRoomWhistleAuthorizer } from "../../whistle/application/team-room-whistle.authorizer.js";
import type { TeamDisciplineService } from "../application/team-discipline.service.js";

/**
 * Adapts Team Room enforcement (Teams-owned, includes the Team-scoped Red suspension) to the narrow
 * Whistle port. Teams errors propagate to the API error handler, so Whistle never sees them.
 */
export function createTeamRoomWhistleAccess(
  discipline: Pick<TeamDisciplineService, "requireTeamRoomAccess">,
): TeamRoomWhistleAuthorizer {
  return {
    async requireTeamRoomAccess(userId, teamId) {
      await discipline.requireTeamRoomAccess(userId, teamId);
    },
  };
}
