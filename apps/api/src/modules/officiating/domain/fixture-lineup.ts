import { OfficiatingError } from "./officiating-error.js";

// The frozen fixture lineup is Tournament's record of who may take part, and the Referee Board reads it. Field state
// is not stored: it is replayed from the recorded substitutions in revision order, so the event log stays the only
// history. A player is eligible only when frozen for that side; Team roster changes after the freeze do not matter.

export type LineupSide = "HOME" | "AWAY";

export interface FrozenPlayer {
  readonly userId: string;
  readonly side: LineupSide;
  readonly role: "STARTER" | "BENCH";
}

export interface SubstitutionFact {
  readonly side: LineupSide | null;
  readonly kind: string;
  readonly playerUserId: string | null;
  readonly incomingUserId: string | null;
  readonly cardKind?: string | null;
}

export interface FieldState {
  /** Frozen players of the side who are on the pitch right now, keyed by side. */
  readonly onField: Readonly<Record<LineupSide, ReadonlySet<string>>>;
  /** Frozen players of the side who are substitutes right now (frozen, not on the pitch). */
  readonly bench: Readonly<Record<LineupSide, ReadonlySet<string>>>;
  readonly dismissed: ReadonlySet<string>;
  readonly frozen: Readonly<Record<LineupSide, ReadonlySet<string>>>;
}

export function replayField(
  frozen: readonly FrozenPlayer[],
  substitutions: readonly SubstitutionFact[],
): FieldState {
  const onField: Record<LineupSide, Set<string>> = { HOME: new Set(), AWAY: new Set() };
  const frozenBySide: Record<LineupSide, Set<string>> = { HOME: new Set(), AWAY: new Set() };
  for (const player of frozen) {
    frozenBySide[player.side].add(player.userId);
    if (player.role === "STARTER") onField[player.side].add(player.userId);
  }
  const cautioned = new Set<string>();
  const dismissed = new Set<string>();
  for (const fact of substitutions) {
    if (!fact.side || !fact.playerUserId || !frozenBySide[fact.side].has(fact.playerUserId))
      continue;
    if (fact.kind === "CARD") {
      if (
        fact.cardKind === "RED" ||
        (fact.cardKind === "YELLOW" && cautioned.has(fact.playerUserId))
      ) {
        dismissed.add(fact.playerUserId);
        onField[fact.side].delete(fact.playerUserId);
      } else if (fact.cardKind === "YELLOW") {
        cautioned.add(fact.playerUserId);
      }
    } else if (
      fact.kind === "SUB" &&
      fact.incomingUserId &&
      frozenBySide[fact.side].has(fact.incomingUserId) &&
      !dismissed.has(fact.incomingUserId)
    ) {
      onField[fact.side].delete(fact.playerUserId);
      onField[fact.side].add(fact.incomingUserId);
    }
  }
  const availableBench = (side: LineupSide) =>
    new Set([...frozenBySide[side]].filter((id) => !onField[side].has(id) && !dismissed.has(id)));
  const bench: Record<LineupSide, Set<string>> = {
    HOME: availableBench("HOME"),
    AWAY: availableBench("AWAY"),
  };
  return { onField, bench, dismissed, frozen: frozenBySide };
}

/** An event attributed to a player must name someone frozen for that side. Attribution is never invented. */
export function assertFrozenParticipant(
  field: FieldState,
  side: LineupSide,
  userId: string | null,
): void {
  if (userId !== null && !field.frozen[side].has(userId)) {
    throw new OfficiatingError(
      "OFFICIATING_PARTICIPANT_INVALID",
      "That player is not in the frozen lineup of this side",
    );
  }
}

/** A substitution takes a substitute onto the pitch in place of a player who is currently on it. */
export function assertSubstitution(
  field: FieldState,
  side: LineupSide,
  outgoingUserId: string,
  incomingUserId: string,
): void {
  if (!field.onField[side].has(outgoingUserId)) {
    throw new OfficiatingError(
      "OFFICIATING_SUBSTITUTION_INVALID",
      "The player coming off is not on the pitch",
    );
  }
  if (!field.bench[side].has(incomingUserId)) {
    throw new OfficiatingError(
      "OFFICIATING_SUBSTITUTION_INVALID",
      "The player coming on is not a substitute in the frozen lineup",
    );
  }
}
