import type { MatchRefereeCandidate } from "@hooma/contracts/officiating";
import type { PrismaClient } from "@hooma/database";

/**
 * Read-only projection of a Team's active players, used to validate event attribution.
 * Teams owns membership; this reader never writes. Teams should own the public read when it is next reconciled.
 */
export class PrismaRefereeRosterReader {
  constructor(private readonly db: PrismaClient) {}

  async activePlayerIds(teamId: string): Promise<ReadonlySet<string>> {
    const rows = await this.db.teamPlayer.findMany({
      where: { teamId, active: true, leftAt: null },
      select: { userId: true },
    });
    return new Set(rows.map((row) => row.userId));
  }
}

// Match-associated suggestions use the existing Teams membership roles. Only public
// presentation fields leave this projection; the appointment still resolves and
// checks eligibility under the Board owner lock.
export async function readTeamRefereeCandidates(db: PrismaClient, teamIds: readonly string[]) {
  const teams = await db.team.findMany({
    where: { id: { in: [...teamIds] }, status: "ACTIVE" },
    select: {
      players: { where: { active: true, leftAt: null }, select: { userId: true } },
      responsibilities: { where: { revokedAt: null }, select: { userId: true, role: true } },
      community: {
        select: {
          memberships: {
            where: { leftAt: null, role: { in: ["FOUNDER", "COACH"] } },
            select: { userId: true, role: true },
          },
        },
      },
    },
  });
  const roles = new Map<string, Set<MatchRefereeCandidate["roles"][number]>>();
  const add = (userId: string, role: MatchRefereeCandidate["roles"][number]) => {
    const current = roles.get(userId) ?? new Set<MatchRefereeCandidate["roles"][number]>();
    current.add(role);
    roles.set(userId, current);
  };
  for (const team of teams) {
    for (const player of team.players) add(player.userId, "PLAYER");
    for (const member of team.responsibilities)
      add(member.userId, member.role === "COACH" ? "COACH" : "MANAGER");
    for (const member of team.community?.memberships ?? [])
      add(member.userId, member.role === "COACH" ? "COACH" : "MANAGER");
  }
  return readRefereeCandidatePresentations(db, roles);
}

export async function readRefereeCandidatePresentations(
  db: PrismaClient,
  roles: ReadonlyMap<string, ReadonlySet<MatchRefereeCandidate["roles"][number]>>,
): Promise<MatchRefereeCandidate[]> {
  if (!roles.size) return [];
  const users = await db.userPresentation.findMany({
    where: {
      userId: { in: [...roles.keys()] },
      user: {
        sanctionsReceived: {
          none: {
            actionType: "ACCOUNT_DISABLED",
            clearedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
        },
      },
    },
    select: { userId: true, username: true, displayName: true },
    orderBy: { username: "asc" },
  });
  return users.map(({ userId, ...presentation }) => ({
    ...presentation,
    roles: [...(roles.get(userId) ?? [])],
  }));
}
