import type { ArenaLeaderboardPerson } from "@hooma/contracts/arena";
import type {
  LeaderboardPersonReader,
  RankingKind,
} from "../../identity/application/leaderboard-person.reader.js";
import type { ArenaPublicReader } from "./arena-public.reader.js";

const PAGE_SIZE = 32;
const PARALLEL_SCORES = 4;
const TOP = 20;

/** Compose the exact Player Card score. Competition win rate remains a separate public statistic. */
export function createArenaPersonTable(
  people: LeaderboardPersonReader,
  score: (id: string) => Promise<{ rating: number }>,
  records: Pick<ArenaPublicReader, "readRecords">,
) {
  return async function personTable(
    kind: RankingKind,
  ): Promise<{ items: ArenaLeaderboardPerson[] }> {
    let after: string | null = null;
    let top: (ArenaLeaderboardPerson & { userId: string })[] = [];
    for (;;) {
      const page = await people.rankingCandidates(kind, after, PAGE_SIZE);
      for (let i = 0; i < page.length; i += PARALLEL_SCORES) {
        const scored = await Promise.all(
          page.slice(i, i + PARALLEL_SCORES).map(async (candidate) => ({
            ...candidate,
            score: (await score(candidate.userId)).rating,
            wins: 0,
            losses: 0,
            played: 0,
          })),
        );
        top = [...top, ...scored]
          .sort((a, b) => b.score - a.score || a.username.localeCompare(b.username))
          .slice(0, TOP);
      }
      if (page.length < PAGE_SIZE) break;
      after = page[page.length - 1]!.userId;
    }
    const facts =
      kind === "athletes" ? await records.readRecords(top.map(({ userId }) => userId)) : [];
    const byId = new Map(facts.map((row) => [row.userId, row]));
    return {
      items: top.map(({ userId, ...row }) => {
        const fact = byId.get(userId);
        return fact ? { ...row, wins: fact.wins, losses: fact.losses, played: fact.played } : row;
      }),
    };
  };
}
