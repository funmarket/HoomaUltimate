import type { WhistleList, WhistleListItem } from "../api";

export function emptyWhistleList(): WhistleList {
  return { items: [], remainingToday: 0, resetsAt: "", nextCursor: null };
}

export function whistleListPath(path: string, cursor?: string): string {
  return cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path;
}

function mergeItems(
  current: readonly WhistleListItem[],
  incoming: readonly WhistleListItem[],
  now: number,
): WhistleListItem[] {
  const items = new Map(
    current.filter((item) => Date.parse(item.expiresAt) > now).map((item) => [item.id, item]),
  );
  for (const item of incoming) items.set(item.id, item);
  return [...items.values()].filter((item) => Date.parse(item.expiresAt) > now);
}

export function mergeNewestWhistlePage(current: WhistleList, incoming: WhistleList): WhistleList {
  const now = Date.parse(incoming.serverNow ?? "") || Date.now();
  if (!current.items.length) return { ...incoming, items: mergeItems([], incoming.items, now) };

  const currentIds = new Set(current.items.map((item) => item.id));
  const overlapsLoadedHistory = incoming.items.some((item) => currentIds.has(item.id));

  return {
    items: mergeItems(current.items, incoming.items, now),
    ...(incoming.serverNow ? { serverNow: incoming.serverNow } : {}),
    ...(incoming.dailyLimit !== undefined && { dailyLimit: incoming.dailyLimit }),
    remainingToday: incoming.remainingToday,
    resetsAt: incoming.resetsAt,
    nextCursor: overlapsLoadedHistory ? current.nextCursor : incoming.nextCursor,
  };
}

export function mergeOlderWhistlePage(current: WhistleList, incoming: WhistleList): WhistleList {
  const now = Date.parse(incoming.serverNow ?? "") || Date.now();
  return {
    items: mergeItems(current.items, incoming.items, now),
    ...(incoming.serverNow ? { serverNow: incoming.serverNow } : {}),
    ...(incoming.dailyLimit !== undefined && { dailyLimit: incoming.dailyLimit }),
    remainingToday: incoming.remainingToday,
    resetsAt: incoming.resetsAt,
    nextCursor: incoming.nextCursor,
  };
}
