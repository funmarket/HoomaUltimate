import type { ArenaLeaderboardPerson } from "@hooma/contracts/arena";

export type RankingKind = "players" | "athletes";
export type RankingCandidate = Omit<
  ArenaLeaderboardPerson,
  "score" | "wins" | "losses" | "played"
> & {
  userId: string;
};

export interface LeaderboardPersonReader {
  rankingCandidates(
    kind: RankingKind,
    after: string | null,
    limit: number,
  ): Promise<RankingCandidate[]>;
}
