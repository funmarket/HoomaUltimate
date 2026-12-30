import type { CountryCode } from "@hooma/contracts/countries";
import type { FixtureFilters } from "@hooma/contracts/team-games";
import { parseStreamLink, streamLinkAddress } from "@hooma/contracts/arena-live";
import {
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  type FootballFormatInput,
  type TeamCapabilityInput,
  type TeamChallengeCreateInput,
  type TeamCreateInput,
  type TeamLineupInput,
  type TeamUpdateInput,
} from "@hooma/contracts";
import { TeamError } from "../domain/team-error.js";
import type { CommunityCoachAuthorizer } from "../../communities/application/community-coach.authorizer.js";
import type { ApprovedPitchReader } from "../../pitch/application/approved-pitch.reader.js";
import type { PlatformAdminAuthorizer } from "../../platform-admin/application/platform-admin.authorizer.js";
import { directResponsibilityHasCapability } from "../domain/team-access.js";
import type { TeamChallengeAcceptanceRepository } from "./team-challenge-acceptance.repository.js";
import { describeReadiness } from "../domain/team-challenge-readiness.js";
import type { TeamChallengeReadinessService } from "./team-challenge-readiness.service.js";
import type { TeamLifecycleRepository } from "./team-lifecycle.repository.js";
import type { TeamAccessRecord, TeamListInput, TeamRepository } from "./team.repository.js";

export class TeamService {
  constructor(
    private readonly repository: TeamRepository,
    private readonly communityCoachAuthorizer: CommunityCoachAuthorizer,
    private readonly lifecycle: TeamLifecycleRepository,
    private readonly platformAdmin: PlatformAdminAuthorizer,
    private readonly acceptance: TeamChallengeAcceptanceRepository,
    private readonly readiness: TeamChallengeReadinessService,
    private readonly pitch?: ApprovedPitchReader,
  ) {}

  publicFixtures(cursor?: string, live?: boolean, filters?: FixtureFilters) {
    return this.repository.publicFixtures(cursor, live, filters);
  }

  publicTeamIdsInCountry(country: CountryCode) {
    return this.repository.publicTeamIdsInCountry(country);
  }

  async publicFixture(kind: "challenge" | "game", id: string) {
    const row = await this.repository.publicFixture(kind, id);
    if (!row) throw new TeamError(404, "TEAM_CHALLENGE_NOT_FOUND", "Challenge not found");
    return row;
  }

  async gameBroadcast(userId: string, gameId: string) {
    const row = await this.repository.gameBroadcast(gameId, userId);
    if (!row) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    return row;
  }

  async setGameBroadcast(userId: string, gameId: string, link: string) {
    const stream = link ? parseStreamLink(link) : null;
    if (link && !stream) throw new TeamError(400, "INVALID_STREAM", "Invalid stream link");
    if (
      !(await this.repository.setGameBroadcast(gameId, userId, stream && streamLinkAddress(stream)))
    )
      throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
  }

  listPublic(input: TeamListInput) {
    return this.repository.listPublic({ ...input, limit: Math.min(Math.max(input.limit, 1), 100) });
  }

  async getPublic(teamId: string) {
    const team = await this.repository.getPublic(teamId);
    if (!team) throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
    return team;
  }

  async managedDetail(userId: string, teamId: string) {
    const anyTeam = await this.platformAdmin.isPlatformAdmin(userId);
    const team = await this.repository.getManaged(teamId, userId, anyTeam);
    if (!team) throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
    return team;
  }

  /** Players and managers (and Platform Admin) may read the Team's own images, private Community included. */
  async assertCanViewTeamMedia(userId: string, teamId: string): Promise<void> {
    if (!(await this.canViewTeam(userId, teamId)))
      throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
  }

  /** Active players, managers and Platform Admin. */
  async canViewTeam(userId: string, teamId: string): Promise<boolean> {
    const anyTeam = await this.platformAdmin.isPlatformAdmin(userId);
    return this.repository.isMember(teamId, userId, anyTeam);
  }

  myTeams(userId: string) {
    return this.repository.listMine(userId);
  }

  /** Teammates and responsibility holders of the user's current Teams, for Play referee choice. */
  organizerTeamPeople(userId: string) {
    return this.repository.organizerTeamPeople(userId);
  }

  managedTeams(userId: string) {
    return this.repository.listManaged(userId);
  }

  recruitingTeams(userId: string) {
    return this.lifecycle.listRecruitingTeams(userId);
  }

  incomingPlayerOffers(userId: string) {
    return this.lifecycle.listIncomingPlayerOffers(userId);
  }

  pendingPlayerOffersForRecruiter(userId: string) {
    return this.lifecycle.listPendingPlayerOffersForRecruiter(userId);
  }

  async sendPlayerOfferToUser(
    userId: string,
    teamId: string,
    targetUserId: string,
    message: string | null,
  ) {
    await this.requireCapability(userId, teamId, "MANAGE_ROSTER");
    if (targetUserId === userId) {
      throw new TeamError(409, "TEAM_OFFER_SELF", "You cannot offer yourself a Team spot");
    }
    if (await this.lifecycle.isActivePlayer(teamId, targetUserId)) {
      throw new TeamError(409, "TEAM_PLAYER_ALREADY_ACTIVE", "This player is already on the Team");
    }
    return this.lifecycle.upsertPlayerOffer(teamId, targetUserId, userId, message);
  }

  async acceptPlayerOffer(userId: string, offerId: string) {
    const offer = await this.lifecycle.getPlayerOfferForTarget(offerId, userId);
    if (!offer) throw new TeamError(404, "TEAM_OFFER_NOT_FOUND", "Team offer not found");
    if (offer.status === "ACCEPTED") return { offer, alreadyAccepted: true };
    if (offer.status !== "PENDING") {
      throw new TeamError(409, "TEAM_OFFER_CLOSED", "This Team offer is already closed");
    }
    const accepted = await this.lifecycle.acceptPlayerOffer(offerId, userId);
    if (!accepted) {
      throw new TeamError(409, "TEAM_OFFER_CLOSED", "This Team offer is already closed");
    }
    return { offer: accepted, alreadyAccepted: false };
  }

  async declinePlayerOffer(userId: string, offerId: string) {
    const offer = await this.lifecycle.getPlayerOfferForTarget(offerId, userId);
    if (!offer) throw new TeamError(404, "TEAM_OFFER_NOT_FOUND", "Team offer not found");
    if (offer.status !== "PENDING") {
      throw new TeamError(409, "TEAM_OFFER_CLOSED", "This Team offer is already closed");
    }
    const declined = await this.lifecycle.declinePlayerOffer(offerId, userId);
    if (!declined) {
      throw new TeamError(409, "TEAM_OFFER_CLOSED", "This Team offer is already closed");
    }
    return { offer: declined };
  }

  async create(userId: string, input: TeamCreateInput) {
    if (input.communityId) {
      await this.communityCoachAuthorizer.requireCoach(input.communityId, userId);
    }
    return this.repository.create(userId, input);
  }

  async update(userId: string, teamId: string, input: TeamUpdateInput) {
    const record = await this.lifecycle.get(teamId);
    if (!record || record.status !== "ACTIVE") {
      throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
    }
    const ownerOrAdmin =
      record.createdByUserId === userId || (await this.platformAdmin.isPlatformAdmin(userId));
    if (!ownerOrAdmin) await this.requireCapability(userId, teamId, "EDIT_TEAM");
    return this.repository.update(teamId, input);
  }

  async assertCanManageIdentityMedia(userId: string, teamId: string): Promise<void> {
    const record = await this.lifecycle.get(teamId);
    if (!record || record.status !== "ACTIVE")
      throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
    if (record.createdByUserId === userId || (await this.platformAdmin.isPlatformAdmin(userId)))
      return;
    await this.requireCapability(userId, teamId, "EDIT_TEAM");
  }
  async archive(userId: string, teamId: string) {
    const record = await this.lifecycle.get(teamId);
    if (!record) throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
    if (record.createdByUserId !== userId && !(await this.platformAdmin.isPlatformAdmin(userId))) {
      throw new TeamError(
        403,
        "TEAM_OWNER_OR_ADMIN_REQUIRED",
        "Team creator or App Admin access required",
      );
    }
    if (record.status === "ARCHIVED") return { ok: true };
    await this.lifecycle.archive(teamId);
    return { ok: true };
  }

  async addPlayer(userId: string, teamId: string, targetUserId: string) {
    await this.requireCapability(userId, teamId, "MANAGE_ROSTER");
    return this.repository.addPlayer(teamId, targetUserId, userId);
  }

  async removePlayer(userId: string, teamId: string, targetUserId: string) {
    await this.requireCapability(userId, teamId, "MANAGE_ROSTER");
    const targetAccess = await this.repository.access(teamId, targetUserId);
    if (targetAccess?.responsibility === "COACH") {
      throw new TeamError(
        409,
        "COACH_REMOVE_FORBIDDEN",
        "Transfer Coach responsibility before removing this player",
      );
    }
    await this.repository.removePlayer(teamId, targetUserId, userId);
    return { ok: true };
  }

  async assignAssistant(
    userId: string,
    teamId: string,
    targetUserId: string,
    capabilities: readonly TeamCapabilityInput[],
  ) {
    await this.requireDirectCoach(userId, teamId);
    if (userId === targetUserId) {
      throw new TeamError(
        409,
        "ASSISTANT_SELF_FORBIDDEN",
        "Coach cannot assign themselves as Assistant",
      );
    }
    await this.repository.assignAssistant(teamId, targetUserId, capabilities, userId);
    return { ok: true };
  }

  async revokeAssistant(userId: string, teamId: string, targetUserId: string) {
    await this.requireDirectCoach(userId, teamId);
    await this.repository.revokeAssistant(teamId, targetUserId, userId);
    return { ok: true };
  }

  async currentLineup(userId: string, teamId: string) {
    await this.requireCapability(userId, teamId, "MANAGE_LINEUP");
    return this.repository.getCurrentLineup(teamId);
  }

  async saveCurrentLineup(userId: string, teamId: string, input: TeamLineupInput) {
    await this.requireCapability(userId, teamId, "MANAGE_LINEUP");
    this.requireFormatConsistency(input);

    const rosterIds = new Set(await this.repository.listActivePlayerIds(teamId));
    const assigned = new Set<string>();

    for (const slot of input.slots) {
      if (!slot.teamPlayerId) continue;
      if (!rosterIds.has(slot.teamPlayerId)) {
        throw new TeamError(
          400,
          "LINEUP_PLAYER_NOT_ON_ROSTER",
          "Lineup slots may only use active Team players",
        );
      }
      if (assigned.has(slot.teamPlayerId)) {
        throw new TeamError(
          400,
          "LINEUP_PLAYER_DUPLICATE",
          "A player cannot occupy more than one lineup slot",
        );
      }
      assigned.add(slot.teamPlayerId);
    }

    if (input.published) {
      const completeStarters = input.slots.every(
        (slot) => slot.isStarter && Boolean(slot.teamPlayerId),
      );
      if (!completeStarters) {
        throw new TeamError(
          400,
          "LINEUP_PUBLISH_INCOMPLETE",
          "Assign every starter before publishing the lineup",
        );
      }
    }

    return this.repository.saveCurrentLineup(userId, teamId, input);
  }

  async createChallenge(userId: string, input: TeamChallengeCreateInput) {
    if (input.challengerTeamId === input.challengedTeamId) {
      throw new TeamError(400, "TEAM_CHALLENGE_SELF", "A Team cannot challenge itself");
    }
    await this.requireCapability(userId, input.challengerTeamId, "CREATE_CHALLENGE");
    if (!(await this.lifecycle.isActive(input.challengedTeamId))) {
      throw new TeamError(404, "TEAM_NOT_FOUND", "Challenged Team not found");
    }
    if (input.placeId) {
      if (!this.pitch) {
        throw new TeamError(503, "PITCH_VALIDATION_UNAVAILABLE", "Pitch validation is unavailable");
      }
      await this.pitch.getApproved(input.placeId);
    }
    const blocker = await this.readiness.firstBlocker(
      input.challengerTeamId,
      input.challengedTeamId,
      input.format,
    );
    if (blocker?.side === "own")
      throw new TeamError(
        409,
        "TEAM_CHALLENGE_NOT_READY",
        `Your Team is not match-ready: it ${describeReadiness(blocker.readiness.reasons)}`,
      );
    if (blocker)
      throw new TeamError(
        409,
        "TEAM_CHALLENGE_OPPONENT_NOT_READY",
        "The opponent Team is not match-ready for this format",
      );
    return this.repository.createChallenge(userId, input);
  }

  /** Manager preflight: reason codes only, never lineup drafts. The create call re-checks authoritatively. */
  async challengeReadiness(
    userId: string,
    teamId: string,
    opponentTeamId: string,
    format: FootballFormatInput,
  ) {
    await this.requireCapability(userId, teamId, "CREATE_CHALLENGE");
    if (!(await this.lifecycle.isActive(opponentTeamId)))
      throw new TeamError(404, "TEAM_NOT_FOUND", "Challenged Team not found");
    const [own, opponent] = await Promise.all([
      this.readiness.read(teamId, format),
      this.readiness.read(opponentTeamId, format),
    ]);
    return { own, opponent: { ready: opponent.ready } };
  }

  incoming(userId: string, limit = 30) {
    return this.repository.listIncoming(userId, Math.min(Math.max(limit, 1), 100));
  }

  outgoing(userId: string, limit = 30) {
    return this.repository.listOutgoing(userId, Math.min(Math.max(limit, 1), 100));
  }

  async challenge(userId: string, challengeId: string) {
    const challenge = await this.repository.getChallengeForUser(challengeId, userId);
    if (!challenge) throw new TeamError(404, "TEAM_CHALLENGE_NOT_FOUND", "Challenge not found");
    return {
      ...challenge,
      canRespond:
        challenge.status === "PENDING" &&
        (await this.hasCapability(userId, challenge.challengedTeamId, "RESPOND_TO_CHALLENGE")),
    };
  }

  async accept(userId: string, challengeId: string) {
    return this.transitionChallenge(userId, challengeId, "ACCEPTED");
  }

  async decline(userId: string, challengeId: string) {
    return this.transitionChallenge(userId, challengeId, "DECLINED");
  }

  async cancel(userId: string, challengeId: string) {
    const challenge = await this.requireChallenge(challengeId);
    await this.requireCapability(userId, challenge.challengerTeamId, "CREATE_CHALLENGE");
    if (challenge.status === "CANCELLED") return challenge;
    if (challenge.status !== "PENDING") {
      throw new TeamError(
        409,
        "TEAM_CHALLENGE_NOT_PENDING",
        "Only a pending challenge can be cancelled",
      );
    }
    const updated = await this.repository.cancelChallenge(challengeId);
    if (!updated) {
      throw new TeamError(
        409,
        "TEAM_CHALLENGE_STATE_CHANGED",
        "Challenge state changed; refresh and try again",
      );
    }
    return updated;
  }

  async messages(userId: string, challengeId: string) {
    await this.requireChallengeCoordination(userId, challengeId);
    return this.repository.listMessages(challengeId);
  }

  async createMessage(userId: string, challengeId: string, body: string) {
    const senderTeamId = await this.requireChallengeCoordination(userId, challengeId);
    return this.repository.createMessage(challengeId, userId, senderTeamId, body);
  }

  games(userId: string, limit = 30) {
    return this.repository.listGames(userId, Math.min(Math.max(limit, 1), 100));
  }

  async game(userId: string, gameId: string) {
    const game = await this.repository.getGame(gameId, userId);
    if (!game) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Team game not found");
    return game;
  }

  /** Narrow membership answer for other domains (for example Pitch group sharing). */
  isActiveMember(teamId: string, userId: string): Promise<boolean> {
    return this.repository.isActiveMember(teamId, userId);
  }

  /** Narrow answer for other domains (for example Tournaments): name and crest of publicly visible Teams. */
  publicIdentities(teamIds: readonly string[]) {
    return this.repository.getPublicIdentities(teamIds);
  }

  /** Narrow answer for other domains (for example pinning Pitch games on the Team page). */
  canManageTeamEvents(teamId: string, userId: string): Promise<boolean> {
    return this.hasCapability(userId, teamId, "MANAGE_TEAM_EVENTS");
  }

  async requireCapability(
    userId: string,
    teamId: string,
    capability: TeamCapabilityInput,
  ): Promise<void> {
    const access = await this.repository.access(teamId, userId);
    if (!access) throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
    if (!this.accessHasCapability(access, capability)) {
      throw new TeamError(
        403,
        "TEAM_CAPABILITY_REQUIRED",
        `Team capability ${capability} required`,
      );
    }
  }

  private requireFormatConsistency(input: TeamLineupInput): void {
    const expectedPlayers = FOOTBALL_FORMAT_PLAYER_COUNTS[input.matchFormat];
    const outfieldPlayers = input.formation
      .split("-")
      .map(Number)
      .reduce((total, count) => total + count, 0);

    if (outfieldPlayers !== expectedPlayers - 1 || input.slots.length !== expectedPlayers) {
      throw new TeamError(
        400,
        "LINEUP_FORMAT_MISMATCH",
        `Formation and slots must match the selected ${expectedPlayers}v${expectedPlayers} format`,
      );
    }
  }

  private accessHasCapability(access: TeamAccessRecord, capability: TeamCapabilityInput): boolean {
    const communityCoach = access.communityRole === "FOUNDER" || access.communityRole === "COACH";
    return (
      communityCoach ||
      directResponsibilityHasCapability(access.responsibility, access.grants, capability)
    );
  }

  private async hasCapability(
    userId: string,
    teamId: string,
    capability: TeamCapabilityInput,
  ): Promise<boolean> {
    const access = await this.repository.access(teamId, userId);
    return Boolean(access && this.accessHasCapability(access, capability));
  }

  /** Returns the Team the user speaks for (challenger side first when they manage both). */
  private async requireChallengeCoordination(userId: string, challengeId: string): Promise<string> {
    const challenge = await this.requireChallenge(challengeId);
    const senderTeamId = (await this.hasCapability(
      userId,
      challenge.challengerTeamId,
      "RESPOND_TO_CHALLENGE",
    ))
      ? challenge.challengerTeamId
      : (await this.hasCapability(userId, challenge.challengedTeamId, "RESPOND_TO_CHALLENGE"))
        ? challenge.challengedTeamId
        : null;
    if (!senderTeamId) throw new TeamError(404, "TEAM_CHALLENGE_NOT_FOUND", "Challenge not found");
    if (challenge.status !== "ACCEPTED") {
      throw new TeamError(
        409,
        "TEAM_CHALLENGE_COORDINATION_NOT_OPEN",
        "Challenge coordination opens only after acceptance",
      );
    }
    return senderTeamId;
  }

  private async transitionChallenge(
    userId: string,
    challengeId: string,
    nextStatus: "ACCEPTED" | "DECLINED",
  ) {
    const challenge = await this.requireChallenge(challengeId);
    await this.requireCapability(userId, challenge.challengedTeamId, "RESPOND_TO_CHALLENGE");
    if (challenge.status === nextStatus) return challenge;
    if (challenge.status !== "PENDING") {
      throw new TeamError(
        409,
        "TEAM_CHALLENGE_NOT_PENDING",
        "Only a pending challenge can be answered",
      );
    }
    const updated =
      nextStatus === "ACCEPTED"
        ? await this.acceptance.accept(challengeId, userId)
        : await this.repository.declineChallenge(challengeId, userId);
    if (!updated) {
      throw new TeamError(
        409,
        "TEAM_CHALLENGE_STATE_CHANGED",
        "Challenge state changed; refresh and try again",
      );
    }
    return updated;
  }

  private async requireChallenge(challengeId: string) {
    const challenge = await this.repository.getChallenge(challengeId);
    if (!challenge) throw new TeamError(404, "TEAM_CHALLENGE_NOT_FOUND", "Challenge not found");
    return challenge;
  }

  async requireDirectCoach(userId: string, teamId: string): Promise<void> {
    const access = await this.repository.access(teamId, userId);
    if (!access || access.responsibility !== "COACH") {
      throw new TeamError(403, "TEAM_COACH_REQUIRED", "Direct Team Coach responsibility required");
    }
  }
}
