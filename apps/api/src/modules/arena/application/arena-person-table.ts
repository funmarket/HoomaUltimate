import type { ArenaLeaderboardPerson } from "@hooma/contracts/arena";
import type {
  LeaderboardPersonReader,
  RankingKind,
  RankingCandidate,
} from "../../identity/application/leaderboard-person.reader.js";
import type { ArenaPublicReader } from "./arena-public.reader.js";

const PAGE_SIZE = 32;
const TOP = 20;

/** Arena orders the canonical Player Card projection; Athlete Passport scoring is not defined yet. */
export function createArenaPersonTable(
  people: LeaderboardPersonReader,
  playerCardScores: (
    ids: readonly string[],
  ) => Promise<ReadonlyMap<string, { overallRating: number }>>,
  records: Pick<ArenaPublicReader, "readRecords">,
) {
  const present = (candidate: RankingCandidate, score: number | null) => ({
    ...candidate,
    score,
    wins: 0,
    losses: 0,
    played: 0,
  });
  return async function personTable(
    kind: RankingKind,
    cursor: string | null = null,
  ): Promise<{ items: ArenaLeaderboardPerson[]; nextCursor: string | null }> {
    if (kind === "athletes") {
      // Browse actual public athletes without pretending to have a sporting rank or score.
      const page = await people.rankingCandidates(kind, cursor, TOP + 1);
      const visible = page.slice(0, TOP);
      const facts = visible.length
        ? await records.readRecords(visible.map(({ userId }) => userId))
        : [];
      const byId = new Map(facts.map((row) => [row.userId, row]));
      return {
        items: visible.map((candidate) => {
          const { userId, ...row } = present(candidate, null);
          const fact = byId.get(userId);
          return fact ? { ...row, wins: fact.wins, losses: fact.losses, played: fact.played } : row;
        }),
        nextCursor: page.length > TOP ? visible[TOP - 1]!.username : null,
      };
    }
    let after: string | null = null;
    let top: (ArenaLeaderboardPerson & { userId: string })[] = [];
    for (;;) {
      const page = await people.rankingCandidates(kind, after, PAGE_SIZE);
      if (page.length) {
        const scores = await playerCardScores(page.map(({ userId }) => userId));
        const scored = page.map((candidate) =>
          present(candidate, scores.get(candidate.userId)!.overallRating),
        );
        top = [...top, ...scored]
          .sort((a, b) => b.score! - a.score! || a.username.localeCompare(b.username))
          .slice(0, TOP);
      }
      if (page.length < PAGE_SIZE) break;
      after = page[page.length - 1]!.userId;
    }
    return {
      items: top.map(({ userId, ...row }) => {
        void userId;
        return row;
      }),
      nextCursor: null,
    };
  };
}
