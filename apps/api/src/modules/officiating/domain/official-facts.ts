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
  readonly cardKind: "WARNING" | "YELLOW" | "RED" | null;
}

export interface ProjectedFact {
  readonly userId: string;
  readonly role: "PLAYER" | "REFEREE";
  readonly teamEntryId: string | null;
  readonly appearance: boolean;
  readonly goals: number;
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
}): ProjectedFact[] {
  const enteredPitch = new Set(
    input.events.flatMap((event) =>
      event.kind === "SUB" && event.incomingUserId ? [event.incomingUserId] : [],
    ),
  );
  const count = (match: (event: FactEvent) => boolean, userId: string) =>
    input.events.filter((event) => event.playerUserId === userId && match(event)).length;

  const players = input.lineup.map((row): ProjectedFact => {
    const goals = count((event) => event.kind === "GOAL", row.userId);
    const yellow = count(
      (event) => event.kind === "CARD" && event.cardKind === "YELLOW",
      row.userId,
    );
    const red = count((event) => event.kind === "CARD" && event.cardKind === "RED", row.userId);
    const fouls = count((event) => event.kind === "FOUL", row.userId);
    return {
      userId: row.userId,
      role: "PLAYER",
      teamEntryId: row.entryId,
      appearance: row.role === "STARTER" || enteredPitch.has(row.userId),
      goals,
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
