import type { Prisma } from "@hooma/database";

type GameShape = {
  id: string;
  format: Prisma.TeamGameGetPayload<object>["format"];
  homeTeamId: string;
  awayTeamId: string;
};

/**
 * Seeds a new Challenge game's squads and formations from each Team's published lineup for the
 * game's format. Idempotent: nothing happens once the game has participants. A User who is on both
 * Teams' lineups stays on the home side; the away formation then publishes as a draft so its
 * coach resolves the clash.
 */
export async function snapshotGameSquads(tx: Prisma.TransactionClient, game: GameShape) {
  if ((await tx.teamGameParticipant.count({ where: { gameId: game.id } })) > 0) return;
  const claimed = new Set<string>();
  for (const [side, teamId] of [
    ["HOME", game.homeTeamId],
    ["AWAY", game.awayTeamId],
  ] as const) {
    const lineup = await tx.teamLineup.findFirst({
      where: { teamId, published: true, active: true, matchFormat: game.format },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: {
        name: true,
        formation: true,
        matchFormat: true,
        createdByUserId: true,
        slots: {
          orderBy: { sortOrder: "asc" },
          select: {
            teamPlayerId: true,
            position: true,
            x: true,
            y: true,
            isStarter: true,
            sortOrder: true,
            teamPlayer: { select: { userId: true } },
          },
        },
      },
    });
    if (!lineup) continue;

    const participantBySlotPlayer = new Map<string, string>();
    let unresolvedStarter = false;
    for (const slot of lineup.slots) {
      if (!slot.teamPlayerId || !slot.teamPlayer) {
        if (slot.isStarter) unresolvedStarter = true;
        continue;
      }
      if (participantBySlotPlayer.has(slot.teamPlayerId)) continue;
      if (claimed.has(slot.teamPlayer.userId)) {
        if (slot.isStarter) unresolvedStarter = true;
        continue;
      }
      claimed.add(slot.teamPlayer.userId);
      const participant = await tx.teamGameParticipant.create({
        data: {
          gameId: game.id,
          teamId,
          side,
          userId: slot.teamPlayer.userId,
          teamPlayerId: slot.teamPlayerId,
          source: "TEAM_PLAYER",
          selectedByUserId: lineup.createdByUserId,
        },
        select: { id: true },
      });
      participantBySlotPlayer.set(slot.teamPlayerId, participant.id);
    }

    const participantFor = (teamPlayerId: string | null) =>
      (teamPlayerId && participantBySlotPlayer.get(teamPlayerId)) || null;
    const bench = lineup.slots
      .filter((slot) => !slot.isStarter)
      .map((slot) => participantFor(slot.teamPlayerId))
      .filter((id): id is string => id !== null);
    await tx.teamGameFormation.create({
      data: {
        gameId: game.id,
        teamId,
        side,
        createdByUserId: lineup.createdByUserId,
        name: lineup.name,
        formation: lineup.formation,
        matchFormat: lineup.matchFormat,
        published: !unresolvedStarter,
        isCurrent: true,
        slots: {
          create: lineup.slots
            .filter((slot) => slot.isStarter)
            .map((slot, index) => ({
              participantId: participantFor(slot.teamPlayerId),
              position: slot.position,
              x: slot.x,
              y: slot.y,
              isStarter: true,
              sortOrder: index,
            })),
        },
        bench: { create: bench.map((participantId, sortOrder) => ({ participantId, sortOrder })) },
      },
    });
  }
}
