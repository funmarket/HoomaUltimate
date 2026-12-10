import type { Prisma } from "@hooma/database";

export function publicTeamWhere(): Prisma.TeamWhereInput {
  return {
    status: "ACTIVE",
    OR: [{ communityId: null }, { community: { visibility: "PUBLIC" } }],
  };
}
