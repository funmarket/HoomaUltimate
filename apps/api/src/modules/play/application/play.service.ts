import type {
  PlayEventInviteInput,
  PlayLookingFor,
  PlayPlayerAvailabilityInput,
  PlayPlayerListingInput,
  PlayTeamOfferInput,
} from "@hooma/contracts/play";
import { AppError } from "../../../http/errors/app-error.js";
import type {
  PlayEventGateway,
  PlayPitchStandingGateway,
  PlayTeamOfferGateway,
} from "./play-actions.js";
import type { PlayPlayerListingRepository } from "./play.repository.js";

/**
 * Exclusive value still sent to older cached clients (adapter, retired with the column):
 * game wins when both intentions are active, null when neither is.
 */
function legacyLookingFor(row: {
  lookingForGame: boolean;
  lookingForTeam: boolean;
}): PlayLookingFor | null {
  if (row.lookingForGame) return "GAME";
  return row.lookingForTeam ? "TEAM" : null;
}

function withLegacyChoice<T extends { lookingForGame: boolean; lookingForTeam: boolean }>(row: T) {
  return { ...row, lookingFor: legacyLookingFor(row) };
}

export class PlayService {
  constructor(
    private readonly repository: PlayPlayerListingRepository,
    private readonly teams: PlayTeamOfferGateway,
    private readonly events: PlayEventGateway,
    private readonly pitchStanding: PlayPitchStandingGateway,
  ) {}

  async listPublic(limit = 30) {
    const { items } = await this.repository.listPublic(Math.min(Math.max(limit, 1), 100));
    const userIds = items.map((item) => item.userId);
    const [attendance, yellowCards] = await Promise.all([
      this.events.attendanceSummaries(userIds),
      this.pitchStanding.playersWithActiveNoShowWarning(userIds),
    ]);
    return {
      items: items.map(({ userId, ...item }) => ({
        ...withLegacyChoice(item),
        attendance: attendance.get(userId),
        pitchYellowCard: yellowCards.has(userId),
      })),
    };
  }

  openMatches(limit = 50, cursor?: string) {
    return this.events.listOpenPlay({
      limit: Math.min(Math.max(limit, 1), 100),
      ...(cursor ? { cursor } : {}),
    });
  }

  matchDetail(userId: string, eventId: string) {
    return this.events.getVisiblePlay(eventId, userId);
  }

  async getMine(userId: string) {
    const mine = await this.repository.getMine(userId);
    return mine ? withLegacyChoice(mine) : null;
  }

  async setMyAvailability(userId: string, input: PlayPlayerAvailabilityInput) {
    return withLegacyChoice(await this.repository.setMyAvailability(userId, input));
  }

  /** Adapter for the retired exclusive PUT: publishes and activates exactly that intention. */
  async saveMyLegacyChoice(userId: string, input: PlayPlayerListingInput) {
    return withLegacyChoice(await this.repository.saveMyLegacyChoice(userId, input));
  }

  /** Withdraws the card from discovery; both intentions are kept for a later republish. */
  async removeMine(userId: string) {
    return { removed: await this.repository.unpublishMine(userId) };
  }

  managedPlayEvents(userId: string, history = false) {
    return this.events.listManagedPlayEvents(userId, history ? new Date() : undefined);
  }

  /** The creator's own list: upcoming and past, public and private, in one place. */
  minePlayEvents(userId: string, cursor?: string | null, limit?: number) {
    return this.events.listMinePlayEvents(userId, cursor, limit);
  }

  /**
   * People the organiser may choose as referee without a community: teammates, coaches and managers of the
   * organiser's current Teams, plus players of recent Play games the organiser hosted or played in. The organiser is
   * excluded. Eligibility is checked again by the Referee Board when the appointment is written.
   */
  async refereeCandidates(organizerId: string) {
    const [teamPeople, recentPlayers] = await Promise.all([
      this.teams.organizerTeamPeople(organizerId),
      this.events.recentPlayParticipants(organizerId),
    ]);
    const byUsername = new Map<
      string,
      { username: string; displayName: string; roles: Set<"COACH" | "MANAGER" | "PLAYER"> }
    >();
    const add = (username: string, displayName: string, role: "COACH" | "MANAGER" | "PLAYER") => {
      const existing = byUsername.get(username);
      if (existing) existing.roles.add(role);
      else byUsername.set(username, { username, displayName, roles: new Set([role]) });
    };
    for (const person of teamPeople) {
      if (person.userId === organizerId) continue;
      add(
        person.username,
        person.displayName,
        person.role === "COACH" ? "COACH" : person.role === "ASSISTANT" ? "MANAGER" : "PLAYER",
      );
    }
    for (const person of recentPlayers) {
      if (person.userId === organizerId) continue;
      add(person.username, person.displayName, "PLAYER");
    }
    return {
      items: [...byUsername.values()]
        .slice(0, 50)
        .map((candidate) => ({ ...candidate, roles: [...candidate.roles] })),
    };
  }

  async sendTeamOffer(userId: string, listingId: string, input: PlayTeamOfferInput) {
    const target = await this.repository.resolveTarget(listingId, "TEAM");
    if (!target) {
      throw new AppError(
        404,
        "PLAY_TEAM_TARGET_NOT_AVAILABLE",
        "This player is no longer looking for a Team",
      );
    }
    return this.teams.sendPlayerOfferToUser(
      userId,
      input.teamId,
      target.userId,
      input.message ?? null,
    );
  }

  async sendEventInvite(userId: string, listingId: string, input: PlayEventInviteInput) {
    const target = await this.repository.resolveTarget(listingId, "GAME");
    if (!target) {
      throw new AppError(
        404,
        "PLAY_GAME_TARGET_NOT_AVAILABLE",
        "This player is no longer looking for a Game",
      );
    }
    return this.events.invitePlayer(userId, input.eventId, target.userId);
  }

  async actionState(userId: string) {
    const [offers, invites] = await Promise.all([
      this.teams.pendingPlayerOffersForRecruiter(userId),
      this.events.pendingPlayerInvitesForManager(userId),
    ]);
    const [teamListings, gameListings] = await Promise.all([
      this.repository.listByUserIds(
        [...new Set(offers.map((offer) => offer.targetUserId))],
        "TEAM",
      ),
      this.repository.listByUserIds(
        [...new Set(invites.map((invite) => invite.targetUserId))],
        "GAME",
      ),
    ]);
    const teamListingByUser = new Map(
      teamListings.map((listing) => [listing.userId, listing.listingId]),
    );
    const gameListingByUser = new Map(
      gameListings.map((listing) => [listing.userId, listing.listingId]),
    );

    return {
      teamOffers: offers.flatMap((offer) => {
        const listingId = teamListingByUser.get(offer.targetUserId);
        return listingId ? [{ offerId: offer.id, teamId: offer.teamId, listingId }] : [];
      }),
      eventInvites: invites.flatMap((invite) => {
        const listingId = gameListingByUser.get(invite.targetUserId);
        return listingId ? [{ inviteId: invite.id, eventId: invite.eventId, listingId }] : [];
      }),
    };
  }
}
