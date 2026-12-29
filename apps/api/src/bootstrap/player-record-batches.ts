import type { MatchRecord } from "../modules/officiating/application/player-match-records.js";

export type PlayerRecords = { final: MatchRecord[]; live: MatchRecord[] };
export type OwnedMatchRecord = MatchRecord & { userId: string };

/** Each reader returns just the requested players' records, preserving the existing final/live boundary. */
export function groupPlayerRecords(
  ids: readonly string[],
  final: readonly OwnedMatchRecord[],
  live: readonly OwnedMatchRecord[],
  closed: ReadonlySet<string> = new Set(),
): Map<string, PlayerRecords> {
  const result = new Map(ids.map((id) => [id, { final: [], live: [] } as PlayerRecords]));
  for (const { userId, ...record } of final) result.get(userId)?.final.push(record);
  const finalized = new Set(final.map(({ userId, matchId }) => JSON.stringify([userId, matchId])));
  for (const { userId, ...record } of live) {
    if (!closed.has(record.matchId) && !finalized.has(JSON.stringify([userId, record.matchId]))) {
      result.get(userId)?.live.push(record);
    }
  }
  return result;
}

/** Individual profile reads and ranking batches share a single implementation. */
export function withSinglePlayerRead<T>(many: (ids: readonly string[]) => Promise<Map<string, T>>) {
  return Object.assign(async (id: string) => (await many([id])).get(id)!, { many });
}
