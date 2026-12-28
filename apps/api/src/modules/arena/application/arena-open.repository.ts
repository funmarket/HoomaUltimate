import type { AthletesSport } from "@hooma/contracts/athletes";
import type {
  ArenaChallengeRuleSet,
  ArenaChallengeVisibility,
  ArenaDecider,
} from "@hooma/contracts/arena";
import type { ArenaOpenAudience } from "@hooma/contracts/arena-open";

export type ArenaOpenRecord = {
  readonly id: string;
  readonly userId: string;
  readonly audience: ArenaOpenAudience;
  readonly ruleSet: ArenaChallengeRuleSet;
  readonly amount: number | null;
  readonly title: string | null;
  readonly winRule: string | null;
  readonly rules: string[];
  readonly startsAt: Date | null;
  readonly place: string | null;
  readonly decidedBy: ArenaDecider;
  readonly visibility: ArenaChallengeVisibility;
  readonly expiresAt: Date;
  readonly closedAt: Date | null;
  readonly hiddenAt: Date | null;
  readonly takerCount: number;
  /** What it became, and against whom. */
  readonly agreed: { readonly challengeId: string; readonly opponentUserId: string } | null;
};

export type ArenaOpenNew = Omit<
  ArenaOpenRecord,
  "closedAt" | "hiddenAt" | "takerCount" | "agreed"
> & { readonly sport: AthletesSport; readonly now: Date };

/** Why a member could not take it: it is over, or they are not in Arena. */
export type ArenaOpenRefusal = "CLOSED" | "NOT_JOINED";

export interface ArenaOpenRepository {
  /** False when its owner is not in Arena. */
  create(input: ArenaOpenNew): Promise<boolean>;
  find(id: string): Promise<ArenaOpenRecord | null>;
  /** Posts for everyone still without an opponent, the latest first. */
  listForEveryone(input: {
    readonly cursor: string | undefined;
    readonly limit: number;
    readonly now: Date;
  }): Promise<{ readonly rows: readonly ArenaOpenRecord[]; readonly nextCursor: string | null }>;
  /** What the member posted and what they want, still without an opponent. */
  listOwn(
    userId: string,
    now: Date,
  ): Promise<{ readonly posted: readonly ArenaOpenRecord[]; readonly takenIds: readonly string[] }>;
  /** Who wants it, the first ones first. */
  listTakers(id: string, limit: number): Promise<readonly string[]>;
  /** Asking twice changes nothing. Its owner hears of each athlete once. */
  take(id: string, userId: string, now: Date): Promise<ArenaOpenRefusal | null>;
  leave(id: string, userId: string): Promise<void>;
  /**
   * The one moment it gets its opponent: closes it and makes the challenge both agreed on. For a
   * post the opponent must be among its takers; a link takes whoever is first.
   */
  agree(input: {
    readonly id: string;
    readonly ownerUserId: string;
    readonly opponentUserId: string;
    readonly visibility: ArenaChallengeVisibility;
    readonly now: Date;
  }): Promise<{ readonly challengeId: string } | ArenaOpenRefusal>;
  /** Its owner takes it down. */
  close(id: string, now: Date): Promise<void>;
  /** One report per member; enough of them hide it. */
  report(id: string, reporterUserId: string, now: Date): Promise<void>;
}
