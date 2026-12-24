export interface TeamDisciplineCardRecord {
  readonly id: string;
  readonly teamId: string;
  readonly userId: string;
  readonly kind: "YELLOW" | "RED";
  readonly issuedByUserId: string;
  readonly gameId: string | null;
  readonly reason: string;
  readonly suspendedUntil: Date | null;
  readonly consumedByRedId: string | null;
  readonly voidedAt: Date | null;
  readonly voidReason: string | null;
  readonly createdAt: Date;
}

export type IssueYellowResult =
  | { status: "NOT_ACTIVE_PLAYER" }
  | { status: "ISSUED"; yellow: TeamDisciplineCardRecord; red: TeamDisciplineCardRecord | null };

export type VoidCardResult =
  | { status: "NOT_FOUND" }
  | { status: "ALREADY_VOIDED" }
  | { status: "VOIDED"; card: TeamDisciplineCardRecord };

export interface TeamDisciplineRepository {
  /** Atomic per player: serialised, creates the Yellow and, when it completes a pair, the Red. */
  issueYellow(input: {
    teamId: string;
    userId: string;
    issuedByUserId: string;
    gameId: string | null;
    reason: string;
    now: Date;
  }): Promise<IssueYellowResult>;
  voidCard(input: {
    teamId: string;
    cardId: string;
    voidedByUserId: string;
    reason: string;
    now: Date;
  }): Promise<VoidCardResult>;
  list(teamId: string, userId: string | null): Promise<TeamDisciplineCardRecord[]>;
  listReds(
    teamId: string,
    userId: string,
  ): Promise<{ suspendedUntil: Date | null; voidedAt: Date | null }[]>;
  /** The game must belong to the Team for a card to reference it. */
  gameInvolvesTeam(gameId: string, teamId: string): Promise<boolean>;
}
