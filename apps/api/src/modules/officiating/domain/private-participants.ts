import { OfficiatingError } from "./officiating-error.js";

type ParticipantInput = {
  nickname?: string | undefined;
  number?: number | undefined;
  role: "STARTER" | "BENCH";
};

/** Stable shirt/anonymous numbers, local to one fixture side. Explicit numbers are reserved first. */
export function numberPrivateParticipants(players: readonly ParticipantInput[]) {
  const explicit = players.flatMap((player) =>
    player.number === undefined ? [] : [player.number],
  );
  const used = new Set(explicit);
  if (explicit.length !== used.size) {
    throw new OfficiatingError(
      "OFFICIATING_PARTICIPANT_INVALID",
      "Shirt numbers must be unique on each side",
    );
  }
  let next = 1;
  return players.map((player) => {
    while (used.has(next)) next++;
    const number = player.number ?? next;
    used.add(number);
    return { number, role: player.role, nickname: player.nickname ?? null };
  });
}

export function privateParticipantLabel(player: {
  nickname: string | null;
  number: number;
}): string {
  return player.nickname ? `${player.nickname} · #${player.number}` : `#${player.number}`;
}
