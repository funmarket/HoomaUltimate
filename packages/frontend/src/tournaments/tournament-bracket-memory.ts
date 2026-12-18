interface BracketViewMemory {
  scale?: number | undefined;
  left?: number | undefined;
  top?: number | undefined;
  round?: number | undefined;
  scrollY?: number | undefined;
  detailKey?: string | undefined;
}

const MEMORY_TTL_MS = 30 * 60 * 1000;

export function bracketMemoryKey(account: string | null | undefined, tournamentId: string) {
  return `hooma.tournament-bracket.${account ?? "guest"}.${tournamentId}`;
}

export function readBracketMemory(key: string): BracketViewMemory {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const number = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
    const savedAt = number(parsed.savedAt);
    if (savedAt === undefined || Date.now() - savedAt > MEMORY_TTL_MS) return {};
    return {
      scale: number(parsed.scale),
      left: number(parsed.left),
      top: number(parsed.top),
      round: number(parsed.round),
      scrollY: number(parsed.scrollY),
      detailKey: typeof parsed.detailKey === "string" ? parsed.detailKey : undefined,
    };
  } catch {
    return {};
  }
}

export function writeBracketMemory(key: string, memory: BracketViewMemory) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ ...memory, savedAt: Date.now() }));
  } catch {
    // The diagram opens fitted when session storage is unavailable.
  }
}
