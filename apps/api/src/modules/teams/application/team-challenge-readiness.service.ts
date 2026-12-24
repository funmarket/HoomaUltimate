import type { FootballFormatInput } from "@hooma/contracts";
import { evaluateTeamReadiness, type TeamReadiness } from "../domain/team-challenge-readiness.js";
import type { TeamChallengeReadinessRepository } from "./team-challenge-readiness.repository.js";

export class TeamChallengeReadinessService {
  constructor(private readonly repository: TeamChallengeReadinessRepository) {}

  async read(teamId: string, format: FootballFormatInput): Promise<TeamReadiness> {
    return evaluateTeamReadiness(format, await this.repository.readFacts(teamId, format));
  }

  /** Both Teams must be ready before a Challenge is created; returns the first blocker, or null. */
  async firstBlocker(
    challengerTeamId: string,
    challengedTeamId: string,
    format: FootballFormatInput,
  ): Promise<{ side: "own" | "opponent"; readiness: TeamReadiness } | null> {
    const [own, opponent] = await Promise.all([
      this.read(challengerTeamId, format),
      this.read(challengedTeamId, format),
    ]);
    if (!own.ready) return { side: "own", readiness: own };
    if (!opponent.ready) return { side: "opponent", readiness: opponent };
    return null;
  }
}
