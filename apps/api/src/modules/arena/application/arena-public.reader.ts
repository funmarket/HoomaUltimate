import type { ArenaRuleSet } from "@hooma/contracts/arena";
import type { ArenaAthleteLevel, ArenaPassportListQuery } from "@hooma/contracts/arena-passport";
import type { AthletesSport } from "@hooma/contracts/athletes";

export type ArenaPublicAthleteRecord = {
  readonly userId: string;
  readonly nickname: string | null;
  readonly sports: readonly AthletesSport[];
  /** The Passport photo, when the athlete chose one. */
  readonly photoMediaId: string | null;
  /** Published and linked from the card. */
  readonly passportOpen: boolean;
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

/** A published Passport, without the name, which Identity owns. */
export type ArenaPublicPassportRecord = {
  readonly userId: string;
  readonly sports: readonly AthletesSport[];
  readonly disciplines: readonly string[];
  readonly city: string | null;
  readonly country: string | null;
  readonly level: ArenaAthleteLevel | null;
  readonly openToOpportunities: boolean;
  readonly photoMediaId: string | null;
};

/** Only what athletes chose to make public. Nothing here can change Arena data. */
export interface ArenaPublicReader {
  listAthletes(
    input: PageOf<{ readonly sport?: AthletesSport | undefined }>,
  ): Promise<Page<ArenaPublicAthleteRecord>>;
  /** Published Passports, the latest published first. */
  listPassports(
    input: PageOf<
      Omit<ArenaPassportListQuery, "cursor" | "open" | "q"> & {
        readonly open: boolean;
        /** Members whose name matches the text; club and city are matched here. */
        readonly search: { readonly text: string; readonly userIds: readonly string[] } | null;
      }
    >,
  ): Promise<Page<ArenaPublicPassportRecord>>;
  /** Which of these members keep their Passport published. */
  publishedAmong(userIds: readonly string[]): Promise<readonly string[]>;
  /** Accepted or played challenges both athletes made public, the latest agreed first. */
  listChallenges(
    input: PageOf<{ readonly ruleSet?: ArenaRuleSet | undefined }>,
  ): Promise<Page<ArenaPublicChallengeRecord>>;
}
