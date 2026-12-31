import { validateProposedWindow } from "../domain/team-game-schedule-policy.js";
import { TeamError } from "../domain/team-error.js";
import type {
  ProposalDetails,
  TeamGameScheduleProposalRecord,
  TeamGameScheduleRepository,
} from "./team-game-schedule.repository.js";

export interface TeamGameScheduleAccess {
  canViewTeam(userId: string, teamId: string): Promise<boolean>;
  /** Scheduling a Team's game is a Team events responsibility (MANAGE_TEAM_EVENTS). */
  requireManageSchedule(userId: string, teamId: string): Promise<void>;
}

export class TeamGameScheduleService {
  constructor(
    private readonly repository: TeamGameScheduleRepository,
    private readonly access: TeamGameScheduleAccess,
    private readonly now: () => Date = () => new Date(),
    private readonly onScheduleConfirmed: (gameId: string) => Promise<void> = async () => {},
  ) {}

  async list(userId: string, gameId: string) {
    const game = await this.requireGame(gameId);
    const [home, away] = await Promise.all([
      this.access.canViewTeam(userId, game.homeTeamId),
      this.access.canViewTeam(userId, game.awayTeamId),
    ]);
    if (!home && !away) throw notFound();
    return { proposals: (await this.repository.list(gameId)).map(present) };
  }

  /** `side` is the Team the actor proposes for; a newer proposal supersedes the pending one. */
  async propose(userId: string, gameId: string, side: "HOME" | "AWAY", details: ProposalDetails) {
    const game = await this.requireGame(gameId);
    const teamId = side === "HOME" ? game.homeTeamId : game.awayTeamId;
    await this.authorize(userId, teamId);
    const violation = validateProposedWindow(details, this.now());
    if (violation)
      throw new TeamError(400, `TEAM_GAME_SCHEDULE_${violation}`, violationText(violation));
    const result = await this.repository.propose({ gameId, teamId, userId, details });
    return present(unwrap(result));
  }

  async accept(userId: string, gameId: string, proposalId: string) {
    return this.respond(userId, gameId, proposalId, "ACCEPT");
  }
  async decline(userId: string, gameId: string, proposalId: string) {
    return this.respond(userId, gameId, proposalId, "DECLINE");
  }
  async withdraw(userId: string, gameId: string, proposalId: string) {
    return this.respond(userId, gameId, proposalId, "WITHDRAW");
  }

  private async respond(
    userId: string,
    gameId: string,
    proposalId: string,
    decision: "ACCEPT" | "DECLINE" | "WITHDRAW",
  ) {
    const game = await this.requireGame(gameId);
    const proposal = await this.repository.getProposal(gameId, proposalId);
    if (!proposal) throw new TeamError(404, "TEAM_GAME_SCHEDULE_NOT_FOUND", "Proposal not found");
    // Withdrawing belongs to the proposing Team; answering belongs to the other Team.
    const proposer = proposal.proposedByTeamId;
    const responderTeam =
      decision === "WITHDRAW"
        ? proposer
        : proposer === game.homeTeamId
          ? game.awayTeamId
          : game.homeTeamId;
    await this.authorize(userId, responderTeam);
    const now = this.now();
    if (decision === "ACCEPT" && proposal.startsAt <= now)
      throw new TeamError(
        409,
        "TEAM_GAME_SCHEDULE_STALE",
        "This proposal's kickoff has already passed",
      );
    const result = present(
      unwrap(await this.repository.respond({ gameId, proposalId, userId, decision, now })),
    );
    // The accepted schedule is committed; retention follow-up must never undo or fail it.
    if (decision === "ACCEPT") await this.onScheduleConfirmed(gameId).catch(() => undefined);
    return result;
  }

  private async authorize(userId: string, teamId: string) {
    if (!(await this.access.canViewTeam(userId, teamId))) throw notFound();
    await this.access.requireManageSchedule(userId, teamId);
  }

  private async requireGame(gameId: string) {
    const game = await this.repository.getGame(gameId);
    if (!game) throw notFound();
    return game;
  }
}

const notFound = () => new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");

function violationText(violation: string): string {
  return violation === "END_BEFORE_START"
    ? "The match must end after it starts"
    : "The kickoff must be in the future";
}

function unwrap<T>(
  result:
    | {
        status:
          | "GAME_NOT_FOUND"
          | "GAME_CLOSED"
          | "PROPOSAL_NOT_FOUND"
          | "NOT_PENDING"
          | "PLACE_NOT_FOUND";
      }
    | { status: "OK"; value: T },
): T {
  if (result.status === "OK") return result.value;
  const table = {
    GAME_NOT_FOUND: [404, "TEAM_GAME_NOT_FOUND", "Game not found"],
    GAME_CLOSED: [409, "TEAM_GAME_CLOSED", "This game is closed for scheduling"],
    PROPOSAL_NOT_FOUND: [404, "TEAM_GAME_SCHEDULE_NOT_FOUND", "Proposal not found"],
    NOT_PENDING: [409, "TEAM_GAME_SCHEDULE_NOT_PENDING", "This proposal is no longer pending"],
    PLACE_NOT_FOUND: [404, "PLACE_NOT_FOUND", "Venue not found"],
  } as const;
  const [status, code, message] = table[result.status];
  throw new TeamError(status, code, message);
}

function present(proposal: TeamGameScheduleProposalRecord) {
  return {
    id: proposal.id,
    gameId: proposal.gameId,
    proposedByTeamId: proposal.proposedByTeamId,
    startsAt: proposal.startsAt.toISOString(),
    endsAt: proposal.endsAt.toISOString(),
    placeId: proposal.placeId,
    venueName: proposal.venueName,
    address: proposal.address,
    ...(proposal.placeId
      ? {
          ...(proposal.place?.city && { venueCity: proposal.place.city }),
          ...(proposal.place?.countryCode && { venueCountryCode: proposal.place.countryCode }),
        }
      : {
          ...(proposal.venueCity && { venueCity: proposal.venueCity }),
          ...(proposal.venueCountryCode && { venueCountryCode: proposal.venueCountryCode }),
        }),
    status: proposal.status,
    respondedAt: proposal.respondedAt?.toISOString() ?? null,
    createdAt: proposal.createdAt.toISOString(),
  };
}
