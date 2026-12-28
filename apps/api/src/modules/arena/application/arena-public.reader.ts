import type {
  ArenaAthleteQuery,
  ArenaDecider,
  ArenaResultResolution,
  ArenaRuleSet,
  ArenaScores,
} from "@hooma/contracts/arena";
import type { ArenaAthleteLevel, ArenaPassportListQuery } from "@hooma/contracts/arena-passport";
import type { ArenaSide, ArenaTally } from "@hooma/contracts/arena-vote";
import type { AthletesSport } from "@hooma/contracts/athletes";

export type ArenaPublicAthleteRecord = {
  readonly userId: string;
  readonly nickname: string | null;
  readonly sports: readonly AthletesSport[];
  /** The Passport photo, when the athlete chose one. */
  readonly photoMediaId: string | null;
  /** Published and linked from the card. */
  readonly passportOpen: boolean;
  readonly cardOpen: boolean;
};

/** An athlete with what they did in public challenges that were decided. */
export type ArenaRankRecord = ArenaPublicAthleteRecord & {
  readonly wins: number;
  readonly losses: number;
  /** Draws included. */
  readonly played: number;
};

export type ArenaPublicChallengeRecord = {
  readonly id: string;
  readonly ruleSet: ArenaRuleSet;
  readonly amount: number | null;
  readonly title: string | null;
  readonly winRule: string | null;
  readonly rules: string[];
  readonly challengerUserId: string;
  readonly challengedUserId: string;
  readonly decidedBy: ArenaDecider;
  readonly state: "ACCEPTED" | "COMPLETED";
  /** Only for one that is live: people come and watch then. */
  readonly startsAt: Date | null;
  readonly resolution: ArenaResultResolution | null;
  readonly winner: ArenaSide | null;
  /** Set once both athletes confirmed it. */
  readonly result: ArenaScores | null;
  readonly tally: ArenaTally | null;
};

type Page<T> = { readonly rows: readonly T[]; readonly nextCursor: string | null };
type PageOf<F> = F & { readonly cursor?: string | undefined; readonly limit: number };
/** A typed search: the text, and the members whose account name or username holds it. */
type Search = { readonly text: string; readonly userIds: readonly string[] } | null;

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
    input: PageOf<
      Omit<ArenaAthleteQuery, "cursor" | "q"> & {
        /** The name used in Arena is matched here. */
        readonly search: Search;
      }
    >,
  ): Promise<Page<ArenaPublicAthleteRecord>>;
  /** The card of an athlete who shows it. */
  findAthlete(userId: string): Promise<ArenaPublicAthleteRecord | null>;
  /** These athletes with their public results, whether they show a card or not. */
  readRecords(userIds: readonly string[]): Promise<readonly ArenaRankRecord[]>;
  /** Shown athletes with a win, the highest share of wins first, then the most wins. */
  listWinners(input: {
    /** Only challenges decided after this moment count. */
    readonly since: Date | null;
    readonly limit: number;
  }): Promise<readonly ArenaRankRecord[]>;
  /** Shown athletes without a decided public challenge, the latest shown first. */
  listUnranked(limit: number): Promise<readonly ArenaPublicAthleteRecord[]>;
  /** Published Passports, the latest published first. */
  listPassports(
    input: PageOf<
      Omit<ArenaPassportListQuery, "cursor" | "open" | "q"> & {
        readonly open: boolean;
        /** Club and city are matched here. */
        readonly search: Search;
      }
    >,
  ): Promise<Page<ArenaPublicPassportRecord>>;
  /** Which of these members keep their Passport published. */
  publishedAmong(userIds: readonly string[]): Promise<readonly string[]>;
  /** Public challenges: the latest decided first, or the latest agreed first. */
  listChallenges(
    input: PageOf<{
      readonly ruleSet?: ArenaRuleSet | undefined;
      readonly state?: "ACCEPTED" | "COMPLETED" | undefined;
    }>,
  ): Promise<Page<ArenaPublicChallengeRecord>>;
}
