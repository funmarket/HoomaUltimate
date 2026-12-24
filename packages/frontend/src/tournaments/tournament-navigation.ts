/**
 * What a Tournament screen carries between routes, so that returning to it restores the same tab, round and
 * scroll position. It lives in router history state; nothing here is a source of tournament data.
 */
export type TournamentTab = "bracket" | "table" | "matchday" | "fixtures" | "teams";

export interface ReturnState {
  readonly tab?: TournamentTab;
  readonly round?: number;
  readonly scrollY?: number;
  /** An element to focus on return, e.g. the expand control that opened the full bracket. */
  readonly focus?: "full-bracket";
}

export interface FixtureNavigation {
  /** The fixture's route. */
  readonly to: string;
  /** Where the fixture's back control returns to, and the state it arrives with. */
  readonly returnTo: string;
  readonly returnState: ReturnState;
}

const TABS: readonly TournamentTab[] = ["bracket", "table", "matchday", "fixtures", "teams"];

/** Router state is untrusted input: keep only the fields this module understands, with valid values. */
export function readReturnState(state: unknown): ReturnState {
  if (typeof state !== "object" || state === null) return {};
  const raw = state as Record<string, unknown>;
  const out: { tab?: TournamentTab; round?: number; scrollY?: number; focus?: "full-bracket" } = {};
  if (typeof raw.tab === "string" && (TABS as readonly string[]).includes(raw.tab)) {
    out.tab = raw.tab as TournamentTab;
  }
  if (typeof raw.round === "number" && Number.isInteger(raw.round) && raw.round >= 1) {
    out.round = raw.round;
  }
  if (typeof raw.scrollY === "number" && Number.isFinite(raw.scrollY) && raw.scrollY >= 0) {
    out.scrollY = raw.scrollY;
  }
  if (raw.focus === "full-bracket") out.focus = "full-bracket";
  return out;
}

/** The fixture route's back target, when it was opened from a Tournament screen. */
export function readFixtureReturn(
  state: unknown,
): { returnTo: string; returnState: ReturnState } | null {
  if (typeof state !== "object" || state === null) return null;
  const raw = state as Record<string, unknown>;
  if (typeof raw.returnTo !== "string" || !raw.returnTo.startsWith("/tournaments/")) return null;
  return { returnTo: raw.returnTo, returnState: readReturnState(raw.returnState) };
}
