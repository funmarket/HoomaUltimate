import { OfficiatingError } from "./officiating-error.js";

export type KickSide = "HOME" | "AWAY";
export type KickOutcome = "SCORED" | "SAVED" | "MISSED";

export interface ShootoutSetup {
  readonly firstSide: KickSide;
  readonly initialKicks: 3 | 5;
  /** Players eligible at the end of play, including those temporarily absent. */
  readonly players: Readonly<Record<KickSide, readonly string[]>>;
  readonly namedSubstitutes?: Readonly<Record<KickSide, readonly string[]>> | undefined;
  readonly substitutionRemaining?: Readonly<Record<KickSide, number>> | undefined;
}

export type ShootoutAction =
  | {
      readonly kind: "KICK";
      readonly side: KickSide;
      readonly playerId: string;
      readonly outcome: KickOutcome;
    }
  | {
      readonly kind: "CORRECT_KICK";
      readonly correctsId: string;
      readonly outcome: KickOutcome | "VOID";
      readonly voidFollowingIds?: readonly string[] | undefined;
    }
  | { readonly kind: "EXCLUDE"; readonly side: KickSide; readonly playerId: string }
  | {
      readonly kind: "CARD";
      readonly side: KickSide;
      readonly playerId: string;
      readonly card: "YELLOW" | "RED";
    }
  | { readonly kind: "KEEPER"; readonly side: KickSide; readonly playerId: string }
  | { readonly kind: "REPLACE_KEEPER"; readonly side: KickSide; readonly playerId: string };

export type ShootoutRecord = ShootoutAction & { readonly id: string };

type Kick = Extract<ShootoutRecord, { kind: "KICK" }> & {
  readonly attempt: number;
  readonly round: number;
  readonly suddenDeath: boolean;
};

const sides = ["HOME", "AWAY"] as const;
function other(side: KickSide): KickSide {
  return side === "HOME" ? "AWAY" : "HOME";
}

function refuse(message: string): never {
  throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", message);
}

/** Apply explicit amendments to the original kick IDs, then revalidate every retained action in order. */
export function deriveShootout(setup: ShootoutSetup, records: readonly ShootoutRecord[]) {
  type EffectiveRecord = Exclude<ShootoutRecord, { kind: "CORRECT_KICK" }>;
  const effective = new Map<string, EffectiveRecord>();
  const ids = new Set<string>();
  for (const record of records) {
    if (ids.has(record.id)) refuse("Duplicate shootout record");
    ids.add(record.id);
    if (record.kind !== "CORRECT_KICK") {
      effective.set(record.id, record);
      continue;
    }
    const target = effective.get(record.correctsId);
    if (target?.kind !== "KICK") refuse("Choose an effective kick to correct");
    const selected = record.voidFollowingIds ?? [];
    if (selected.length > 0) {
      const kicks = [...effective.values()].filter((entry) => entry.kind === "KICK");
      const following = kicks.slice(kicks.findIndex((kick) => kick.id === target.id) + 1);
      if (
        following.length !== selected.length ||
        following.some((kick, index) => kick.id !== selected[index])
      ) {
        refuse("To restart from this kick, identify all following kicks in order");
      }
      for (const id of selected) effective.delete(id);
    }
    if (record.outcome === "VOID") effective.delete(target.id);
    else effective.set(target.id, { ...target, outcome: record.outcome });
  }
  return replayShootout(setup, [...effective.values()]);
}

function replayShootout(
  setup: ShootoutSetup,
  records: readonly Exclude<ShootoutRecord, { kind: "CORRECT_KICK" }>[],
) {
  const eligible = { HOME: new Set(setup.players.HOME), AWAY: new Set(setup.players.AWAY) };
  if (
    sides.some(
      (side) => eligible[side].size === 0 || eligible[side].size !== setup.players[side].length,
    ) ||
    setup.players.HOME.some((id) => eligible.AWAY.has(id))
  ) {
    refuse("Use a non-empty, distinct eligible lineup for each side");
  }
  const taken = { HOME: new Set<string>(), AWAY: new Set<string>() };
  const named = {
    HOME: new Set(setup.namedSubstitutes?.HOME),
    AWAY: new Set(setup.namedSubstitutes?.AWAY),
  };
  const remaining = {
    HOME: setup.substitutionRemaining?.HOME ?? 0,
    AWAY: setup.substitutionRemaining?.AWAY ?? 0,
  };
  const excluded = { HOME: new Set<string>(), AWAY: new Set<string>() };
  const keepers: Record<KickSide, string | null> = { HOME: null, AWAY: null };
  const cautioned = new Set<string>();
  const kicks: Kick[] = [];
  const counts = { HOME: 0, AWAY: 0 };
  const goals = { HOME: 0, AWAY: 0 };

  function winner(): KickSide | null {
    const initialPairComplete =
      counts.HOME >= setup.initialKicks && counts.AWAY >= setup.initialKicks;
    if (initialPairComplete) {
      if (counts.HOME !== counts.AWAY || goals.HOME === goals.AWAY) return null;
      return goals.HOME > goals.AWAY ? "HOME" : "AWAY";
    }
    return (
      sides.find(
        (side) =>
          goals[side] > goals[other(side)] + Math.max(0, setup.initialKicks - counts[other(side)]),
      ) ?? null
    );
  }

  function rotation(side: KickSide): ReadonlySet<string> {
    const current = taken[side];
    return eligible[side].size === current.size ? new Set() : current;
  }

  for (const record of records) {
    if (winner()) refuse("The shootout already has a winner");
    const { side, playerId } = record;
    const team = eligible[side];
    if (record.kind === "REPLACE_KEEPER") {
      const outgoing = keepers[side];
      if (!outgoing || !team.has(outgoing)) refuse("Identify the goalkeeper who cannot continue");
      if (!excluded[side].delete(playerId)) {
        if (remaining[side] <= 0 || !named[side].delete(playerId)) {
          refuse(
            "Replace the goalkeeper with an equalization exclusion or an entitled named substitute",
          );
        }
        remaining[side]--;
      }
      team.delete(outgoing);
      if (taken[side].delete(outgoing)) taken[side].add(playerId);
      team.add(playerId);
      keepers[side] = playerId;
      continue;
    }
    if (!team.has(playerId)) refuse("That player is not eligible for this shootout");
    if (record.kind === "KEEPER") {
      keepers[side] = playerId;
    } else if (record.kind === "EXCLUDE") {
      if (team.size <= eligible[other(side)].size)
        refuse("Exclude only from the side with more eligible players");
      team.delete(playerId);
      taken[side].delete(playerId);
      excluded[side].add(playerId);
      if (keepers[side] === playerId) keepers[side] = null;
    } else if (record.kind === "CARD") {
      if (record.card === "RED" || cautioned.has(playerId)) {
        team.delete(playerId);
        taken[side].delete(playerId);
        if (keepers[side] === playerId) keepers[side] = null;
      } else {
        cautioned.add(playerId);
      }
    } else {
      if (eligible.HOME.size !== eligible.AWAY.size)
        refuse("Equalize the eligible sides before the next kick");
      const nextSide = kicks.length % 2 === 0 ? setup.firstSide : other(setup.firstSide);
      if (side !== nextSide) refuse("It is the other side’s turn");
      if (rotation(side).has(playerId)) refuse("Every eligible teammate must kick before a repeat");
      if (taken[side].size === team.size) taken[side].clear();
      taken[side].add(playerId);
      counts[side]++;
      if (record.outcome === "SCORED") goals[side]++;
      kicks.push({
        ...record,
        attempt: kicks.length + 1,
        round: counts[side],
        suddenDeath: counts[side] > setup.initialKicks,
      });
    }
  }
  const winningSide = winner();
  const nextSide = winningSide
    ? null
    : kicks.length % 2 === 0
      ? setup.firstSide
      : other(setup.firstSide);
  return {
    kicks,
    keepers,
    replacements: {
      HOME: [...excluded.HOME, ...(remaining.HOME > 0 ? named.HOME : [])],
      AWAY: [...excluded.AWAY, ...(remaining.AWAY > 0 ? named.AWAY : [])],
    },
    goals,
    counts,
    winningSide,
    nextSide,
    eligible: { HOME: [...eligible.HOME], AWAY: [...eligible.AWAY] },
    nextKickers:
      nextSide && eligible.HOME.size === eligible.AWAY.size
        ? [...eligible[nextSide]].filter((id) => !rotation(nextSide).has(id))
        : [],
  };
}
