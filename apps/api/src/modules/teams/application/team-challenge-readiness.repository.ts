import type { FootballFormatInput } from "@hooma/contracts";
import type { TeamReadinessFacts } from "../domain/team-challenge-readiness.js";

export interface TeamChallengeReadinessRepository {
  readFacts(teamId: string, format: FootballFormatInput): Promise<TeamReadinessFacts>;
}
