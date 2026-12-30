import { createHash } from "node:crypto";
import { FOOTBALL_FORMAT_PLAYER_COUNTS, type FootballFormatInput } from "@hooma/contracts";
import type { Prisma } from "@hooma/database";
import type { TeamGameSide } from "@hooma/contracts/team-games";
import { TeamError } from "../domain/team-error.js";

export type FrozenTeamGamePlayer = {
  userId: string;
  side: TeamGameSide;
  role: "STARTER" | "BENCH";
};

export function frozenTeamGameRoster(value: Prisma.JsonValue | null): FrozenTeamGamePlayer[] {
  if (value === null) return [];
  if (!Array.isArray(value)) throw new Error("Invalid frozen TeamGame roster");
  return value.map((row) => {
    if (
      !row ||
      typeof row !== "object" ||
      Array.isArray(row) ||
      typeof row.userId !== "string" ||
      (row.side !== "HOME" && row.side !== "AWAY") ||
      (row.role !== "STARTER" && row.role !== "BENCH")
    ) {
      throw new Error("Invalid frozen TeamGame player");
    }
    return { userId: row.userId, side: row.side, role: row.role };
  });
}

const participant = {
  select: {
    gameId: true,
    teamId: true,
    side: true,
    userId: true,
    removedAt: true,
    selectedAt: true,
    source: true,
    teamPlayer: { select: { active: true, leftAt: true, teamId: true, userId: true } },
  },
} as const;

/** Reads the current publication, including the live eligibility used to validate the freeze. */
export async function readOfficiatingLineups(
  tx: Prisma.TransactionClient,
  game: { id: string; format: FootballFormatInput; homeTeamId: string; awayTeamId: string },
) {
  const formations = await tx.teamGameFormation.findMany({
    where: { gameId: game.id, isCurrent: true, published: true },
    select: {
      id: true,
      side: true,
      teamId: true,
      matchFormat: true,
      updatedAt: true,
      slots: { where: { isStarter: true }, orderBy: { sortOrder: "asc" }, select: { participant } },
      bench: { orderBy: { sortOrder: "asc" }, select: { participant } },
    },
  });
  const choices: Partial<
    Record<TeamGameSide, { digest: string; players: FrozenTeamGamePlayer[] }>
  > = {};
  for (const formation of formations) {
    const side = formation.side;
    const teamId = side === "HOME" ? game.homeTeamId : game.awayTeamId;
    if (
      formation.teamId !== teamId ||
      formation.matchFormat !== game.format ||
      formation.slots.length !== FOOTBALL_FORMAT_PLAYER_COUNTS[game.format]
    )
      continue;
    const rows = [
      ...formation.slots.map(({ participant }) => ({ participant, role: "STARTER" as const })),
      ...formation.bench.map(({ participant }) => ({ participant, role: "BENCH" as const })),
    ];
    const valid = rows.flatMap(({ participant, role }) =>
      participant &&
      !participant.removedAt &&
      participant.gameId === game.id &&
      participant.teamId === teamId &&
      participant.side === side &&
      // Only the registered-account sources are accepted by this two-Team Challenge freeze.
      // GUEST here is an accepted HOOMA account invitation, not an external participant.
      typeof participant.userId === "string" &&
      participant.userId.length > 0 &&
      (participant.source === "GUEST" ||
        (participant.source === "TEAM_PLAYER" &&
          participant.teamPlayer?.active &&
          !participant.teamPlayer.leftAt &&
          participant.teamPlayer.teamId === teamId &&
          participant.teamPlayer.userId === participant.userId))
        ? [
            {
              player: { userId: participant.userId, side, role },
              selectedAt: participant.selectedAt,
            },
          ]
        : [],
    );
    // Missing or ineligible participants do not invalidate the other eligible rows.
    const seen = new Set<string>();
    const eligible = valid.filter(({ player }) => {
      if (seen.has(player.userId)) return false;
      seen.add(player.userId);
      return true;
    });
    if (!eligible.length) continue;
    choices[side] = {
      digest: createHash("sha256")
        .update(JSON.stringify([formation.id, formation.updatedAt, eligible]))
        .digest("hex"),
      players: eligible.map(({ player }) => player),
    };
  }
  return choices;
}

export async function coachedSides(
  tx: Prisma.TransactionClient,
  game: { homeTeamId: string; awayTeamId: string },
  userId: string,
): Promise<TeamGameSide[]> {
  const teams = await tx.team.findMany({
    where: {
      id: { in: [game.homeTeamId, game.awayTeamId] },
      status: "ACTIVE",
      responsibilities: { some: { userId, role: "COACH", revokedAt: null } },
    },
    select: { id: true },
  });
  return teams.map(({ id }) => (id === game.homeTeamId ? "HOME" : "AWAY"));
}

export async function lockTeamGame(tx: Prisma.TransactionClient, gameId: string) {
  const [game] = await tx.$queryRaw<{ status: string }[]>`
    SELECT "status"::text AS "status" FROM "TeamGame" WHERE "id" = ${gameId} FOR UPDATE`;
  return game?.status;
}

export async function requireOpenTeamGame(tx: Prisma.TransactionClient, gameId: string) {
  const status = await lockTeamGame(tx, gameId);
  if (status !== "SCHEDULING" && status !== "CONFIRMED")
    throw new TeamError(409, "TEAM_GAME_CLOSED", "This game is closed");
}
