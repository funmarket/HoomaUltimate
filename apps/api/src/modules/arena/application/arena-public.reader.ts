import type { ArenaRuleSet } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";

export type ArenaPublicAthleteRecord = {
  readonly userId: string;
  readonly nickname: string | null;
  readonly sports: readonly AthletesSport[];
  /** The Passport photo, when the athlete chose one. */
  readonly photoMediaId: string | null;
};

type Party = Pick<ArenaPublicAthleteRecord, "userId" | "nickname">;

export type ArenaPublicChallengeRecord = {
  readonly id: string;
  readonly ruleSet: ArenaRuleSet;
  readonly amount: number | null;
  readonly challenger: Party;
  readonly challenged: Party;
  /** Set once both athletes confirmed it. */
  readonly result: { readonly challengerScore: number; readonly challengedScore: number } | null;
  readonly crowdWinner: "CHALLENGER" | "CHALLENGED" | null;
};

type Page<T> = { readonly rows: readonly T[]; readonly nextCursor: string | null };
type PageOf<F> = F & { readonly cursor?: string | undefined; readonly limit: number };

/** Only what athletes chose to make public. Nothing here can change Arena data. */
export interface ArenaPublicReader {
  listAthletes(
    input: PageOf<{ readonly sport?: AthletesSport | undefined }>,
  ): Promise<Page<ArenaPublicAthleteRecord>>;
  /** Accepted or played challenges both athletes made public, the latest agreed first. */
  listChallenges(
    input: PageOf<{ readonly ruleSet?: ArenaRuleSet | undefined }>,
  ): Promise<Page<ArenaPublicChallengeRecord>>;
}
