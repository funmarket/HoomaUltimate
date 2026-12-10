import { activeSuspensionEnd } from "../domain/team-discipline-policy.js";
import { TeamDisciplineError } from "./team-discipline.error.js";
import type {
  TeamDisciplineCardRecord,
  TeamDisciplineRepository,
} from "./team-discipline.repository.js";

/** Narrow capabilities needed from the Teams authorization owner. */
export interface TeamDisciplineAccess {
  canViewTeam(userId: string, teamId: string): Promise<boolean>;
  requireCoach(userId: string, teamId: string): Promise<void>;
}

export class TeamDisciplineService {
  constructor(
    private readonly repository: TeamDisciplineRepository,
    private readonly access: TeamDisciplineAccess,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async issueYellow(
    actorId: string,
    teamId: string,
    playerUserId: string,
    input: { reason: string; gameId?: string | null | undefined },
  ) {
    await this.requireVisibleCoach(actorId, teamId);
    if (input.gameId && !(await this.repository.gameInvolvesTeam(input.gameId, teamId)))
      throw new TeamDisciplineError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    const result = await this.repository.issueYellow({
      teamId,
      userId: playerUserId,
      issuedByUserId: actorId,
      gameId: input.gameId ?? null,
      reason: input.reason,
      now: this.now(),
    });
    if (result.status === "NOT_ACTIVE_PLAYER")
      throw new TeamDisciplineError(
        409,
        "TEAM_DISCIPLINE_NOT_ACTIVE_PLAYER",
        "Only active Team players receive cards",
      );
    return { yellow: present(result.yellow), red: result.red ? present(result.red) : null };
  }

  /** Authorized correction: the card stays in history, marked void. Voiding a Red lifts its suspension. */
  async voidCard(actorId: string, teamId: string, cardId: string, reason: string) {
    await this.requireVisibleCoach(actorId, teamId);
    const result = await this.repository.voidCard({
      teamId,
      cardId,
      voidedByUserId: actorId,
      reason,
      now: this.now(),
    });
    if (result.status === "NOT_FOUND")
      throw new TeamDisciplineError(404, "TEAM_DISCIPLINE_CARD_NOT_FOUND", "Card not found");
    if (result.status === "ALREADY_VOIDED")
      throw new TeamDisciplineError(
        409,
        "TEAM_DISCIPLINE_CARD_ALREADY_VOIDED",
        "Card is already voided",
      );
    return present(result.card);
  }

  /** Coaches read the whole Team ledger; any other member reads only their own cards. */
  async history(actorId: string, teamId: string) {
    if (!(await this.access.canViewTeam(actorId, teamId)))
      throw new TeamDisciplineError(404, "TEAM_NOT_FOUND", "Team not found");
    const coach = await this.access.requireCoach(actorId, teamId).then(
      () => true,
      () => false,
    );
    const cards = await this.repository.list(teamId, coach ? null : actorId);
    return { cards: cards.map(present) };
  }

  /** Team Room suspension end for a player, or null. The only consumer-facing enforcement signal. */
  async teamRoomSuspendedUntil(teamId: string, userId: string): Promise<Date | null> {
    return activeSuspensionEnd(await this.repository.listReds(teamId, userId), this.now());
  }

  /** Port for the future Team Room Whistle context authorizer. */
  async requireTeamRoomAccess(userId: string, teamId: string): Promise<void> {
    if (!(await this.access.canViewTeam(userId, teamId)))
      throw new TeamDisciplineError(404, "TEAM_NOT_FOUND", "Team not found");
    const until = await this.teamRoomSuspendedUntil(teamId, userId);
    if (until)
      throw new TeamDisciplineError(
        403,
        "TEAM_ROOM_SUSPENDED",
        `Team Room access is suspended until ${until.toISOString()}`,
      );
  }

  private async requireVisibleCoach(actorId: string, teamId: string) {
    if (!(await this.access.canViewTeam(actorId, teamId)))
      throw new TeamDisciplineError(404, "TEAM_NOT_FOUND", "Team not found");
    await this.access.requireCoach(actorId, teamId);
  }
}

function present(card: TeamDisciplineCardRecord) {
  return {
    id: card.id,
    kind: card.kind,
    userId: card.userId,
    issuedByUserId: card.issuedByUserId,
    gameId: card.gameId,
    reason: card.reason,
    suspendedUntil: card.suspendedUntil?.toISOString() ?? null,
    consumedByRedId: card.consumedByRedId,
    voidedAt: card.voidedAt?.toISOString() ?? null,
    voidReason: card.voidReason,
    createdAt: card.createdAt.toISOString(),
  };
}
