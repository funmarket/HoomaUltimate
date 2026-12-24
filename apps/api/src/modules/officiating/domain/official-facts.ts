/**
 * The sporting facts a confirmed official report projects to the people in it. Pure: the board's own lineup and
 * event log are the only inputs. Officiating computes the facts; Tournament stores them and owns the projection.
 */

export interface FactLineupRow {
  readonly userId: string;
  readonly entryId: string;
  readonly role: "STARTER" | "BENCH";
}

export interface FactEvent {
  readonly kind: "GOAL" | "FOUL" | "CARD" | "SUB";
  readonly playerUserId: string | null;
  readonly incomingUserId: string | null;
  readonly clockSeconds?: number;
  readonly ownGoal?: boolean;
  readonly assistUserId?: string | null;
  readonly cardKind: "WARNING" | "YELLOW" | "RED" | null;
}

export interface ProjectedFact {
  readonly userId: string;
  readonly role: "PLAYER" | "REFEREE";
  readonly teamEntryId: string | null;
  readonly appearance: boolean;
  readonly goals: number;
  readonly assists?: number;
  readonly playingSeconds?: number;
  readonly yellowCards: number;
  readonly redCards: number;
  /** Fouls committed by this player, attributed by `playerUserId` in the confirmed log. Zero is a confirmed zero. */
  readonly fouls: number;
}

/**
 * Player facts come from the frozen lineup: a starter appears, a bench player appears only when the event log
 * brings them on. Goals and cards are counted from the player they name. The referee gets one refereeing fact.
 */
export function officialFacts(input: {
  lineup: readonly FactLineupRow[];
  events: readonly FactEvent[];
  refereeUserId: string;
  matchClockSeconds?: number;
}): ProjectedFact[] {
  const enteredPitch = new Set(
    input.events.flatMap((event) =>
      event.kind === "SUB" && event.incomingUserId ? [event.incomingUserId] : [],
    ),
  );
  const count = (match: (event: FactEvent) => boolean, userId: string) =>
    input.events.filter((event) => event.playerUserId === userId && match(event)).length;

  const participation = new Map<string, number>();
  if (input.matchClockSeconds !== undefined) {
    const entered = new Map(
      input.lineup.filter((row) => row.role === "STARTER").map((row) => [row.userId, 0]),
    );
    const cautioned = new Set<string>();
    const leave = (userId: string, at: number) => {
      const since = entered.get(userId);
      if (since === undefined) return;
      participation.set(userId, (participation.get(userId) ?? 0) + Math.max(0, at - since));
      entered.delete(userId);
    };
    for (const event of input.events) {
      if (!event.playerUserId || event.clockSeconds === undefined) continue;
      if (event.kind === "SUB" && event.incomingUserId) {
        leave(event.playerUserId, event.clockSeconds);
        entered.set(event.incomingUserId, event.clockSeconds);
      }
      if (event.kind === "CARD") {
        if (
          event.cardKind === "RED" ||
          (event.cardKind === "YELLOW" && cautioned.has(event.playerUserId))
        ) {
          leave(event.playerUserId, event.clockSeconds);
        } else if (event.cardKind === "YELLOW") {
          cautioned.add(event.playerUserId);
        }
      }
    }
    for (const userId of entered.keys()) leave(userId, input.matchClockSeconds);
  }

  const players = input.lineup.map((row): ProjectedFact => {
    const goals = count((event) => event.kind === "GOAL" && !event.ownGoal, row.userId);
    const assists = input.events.filter(
      (event) => event.kind === "GOAL" && event.assistUserId === row.userId,
    ).length;
    const yellow = count(
      (event) => event.kind === "CARD" && event.cardKind === "YELLOW",
      row.userId,
    );
    const directRed = count(
      (event) => event.kind === "CARD" && event.cardKind === "RED",
      row.userId,
    );
    const red = directRed + (yellow >= 2 ? 1 : 0);
    const fouls = count((event) => event.kind === "FOUL", row.userId);
    return {
      userId: row.userId,
      role: "PLAYER",
      teamEntryId: row.entryId,
      appearance: row.role === "STARTER" || enteredPitch.has(row.userId),
      goals,
      ...(assists > 0 && { assists }),
      ...(input.matchClockSeconds !== undefined && {
        playingSeconds: participation.get(row.userId) ?? 0,
      }),
      yellowCards: yellow,
      redCards: red,
      fouls,
    };
  });

  return [
    ...players,
    {
      // The referee's fact is the row itself: they refereed this fixture. It carries no player appearance or discipline.
      userId: input.refereeUserId,
      role: "REFEREE",
      teamEntryId: null,
      appearance: false,
      goals: 0,
      yellowCards: 0,
      redCards: 0,
      fouls: 0,
    },
  ];
}

/** A correction replaces a goal's attribution while its original identity and position stay stable. */
export function effectiveMatchEvents<
  T extends {
    id: string;
    commandKey?: string;
    correctsEventId?: string | null;
    playerUserId: string | null;
    assistUserId?: string | null;
    ownGoal?: boolean;
    voidGoal?: boolean;
  },
>(events: readonly T[]): T[] {
  const effective = new Map<string, T>();
  for (const event of events) {
    if (!event.correctsEventId) {
      effective.set(event.id, event);
      continue;
    }
    const original = effective.get(event.correctsEventId);
    if (event.voidGoal) {
      effective.delete(event.correctsEventId);
      continue;
    }
    if (original)
      effective.set(original.id, {
        ...original,
        commandKey: event.commandKey,
        correctsEventId: original.id,
        playerUserId: event.playerUserId,
        assistUserId: event.assistUserId ?? null,
        ownGoal: event.ownGoal ?? false,
      });
  }
  return [...effective.values()];
}
