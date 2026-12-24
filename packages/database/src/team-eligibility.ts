// Teams-owned capability projections shared by API authorization reads and Worker delivery.
import type { Prisma, TeamCapability } from "@prisma/client";

const communityManagers = ["FOUNDER", "COACH"] as const;

export function teamCapabilityTeamFilters(
  userId: string,
  capability: TeamCapability,
): Prisma.TeamWhereInput[] {
  return [
    { responsibilities: { some: { userId, role: "COACH", revokedAt: null } } },
    {
      AND: [
        { responsibilities: { some: { userId, role: "ASSISTANT", revokedAt: null } } },
        { capabilityGrants: { some: { userId, capability, revokedAt: null } } },
      ],
    },
    {
      community: {
        memberships: { some: { userId, leftAt: null, role: { in: [...communityManagers] } } },
      },
    },
  ];
}

export function teamCapabilityUserWhere(
  teamId: string,
  communityId: string | null,
  capability: TeamCapability,
): Prisma.UserWhereInput {
  return {
    OR: [
      { teamResponsibilities: { some: { teamId, role: "COACH", revokedAt: null } } },
      {
        AND: [
          { teamResponsibilities: { some: { teamId, role: "ASSISTANT", revokedAt: null } } },
          { teamCapabilityGrants: { some: { teamId, capability, revokedAt: null } } },
        ],
      },
      ...(communityId
        ? [
            {
              communityMemberships: {
                some: { communityId, leftAt: null, role: { in: [...communityManagers] } },
              },
            },
          ]
        : []),
    ],
  };
}
