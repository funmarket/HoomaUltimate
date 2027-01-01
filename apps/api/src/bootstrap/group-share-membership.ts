export interface MemberCommunities {
  requireMember(communityId: string, userId: string): Promise<void>;
}
export interface MemberAthletes {
  requireMemberContent(userId: string, athletesCommunityId: string): Promise<void>;
  requireFounderContent(userId: string, athletesCommunityId: string): Promise<void>;
}
export interface MemberTeams {
  isActiveMember(teamId: string, userId: string): Promise<boolean>;
  canManageTeamEvents(teamId: string, userId: string): Promise<boolean>;
}
export interface GroupShareMembershipDependencies {
  readonly communities: MemberCommunities;
  readonly athletes: MemberAthletes;
  readonly teams: MemberTeams;
}
export async function attemptGroupMembership(check: () => Promise<void>): Promise<boolean> {
  try {
    await check();
    return true;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    if (typeof code === "string" && /_REQUIRED$|_NOT_FOUND$/.test(code)) return false;
    throw error;
  }
}
/** Both booking domains ask the owning group services; no foreign persistence or copied rules. */
export function createGroupShareMembership(deps: GroupShareMembershipDependencies) {
  return {
    isMember(userId: string, targetType: "COMMUNITY" | "ATHLETES" | "TEAM", targetId: string) {
      if (targetType === "COMMUNITY")
        return attemptGroupMembership(() => deps.communities.requireMember(targetId, userId));
      if (targetType === "ATHLETES")
        return attemptGroupMembership(() => deps.athletes.requireMemberContent(userId, targetId));
      return deps.teams.isActiveMember(targetId, userId);
    },
  };
}
