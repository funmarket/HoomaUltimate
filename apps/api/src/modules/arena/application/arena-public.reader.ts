import type { AthletesSport } from "@hooma/contracts/athletes";

export type ArenaPublicAthleteRecord = {
  readonly userId: string;
  readonly nickname: string | null;
  readonly sports: readonly AthletesSport[];
};

/** Only what athletes chose to make public. Nothing here can change Arena data. */
export interface ArenaPublicReader {
  listAthletes(input: {
    readonly sport?: AthletesSport | undefined;
    readonly cursor?: string | undefined;
    readonly limit: number;
  }): Promise<{ rows: ArenaPublicAthleteRecord[]; nextCursor: string | null }>;
}
