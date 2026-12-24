import type { PitchShareTargetMembership } from "../modules/pitch/application/pitch-share-target.repository.js";

interface MemberCommunities {
  requireMember(communityId: string, userId: string): Promise<void>;
}
interface MemberAthletes {
  requireMemberContent(userId: string, athletesCommunityId: string): Promise<void>;
  requireFounderContent(userId: string, athletesCommunityId: string): Promise<void>;
}
interface MemberTeams {
  isActiveMember(teamId: string, userId: string): Promise<boolean>;
  canManageTeamEvents(teamId: string, userId: string): Promise<boolean>;
}

async function attempt(check: () => Promise<void>): Promise<boolean> {
  try {
    await check();
    return true;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    if (typeof code === "string" && /_REQUIRED$|_NOT_FOUND$/.test(code)) return false;
    throw error;
  }
}

/** Composes each owning domain's own membership answer for Pitch's group-share port. */
export function createPitchShareTargetMembership(deps: {
  readonly communities: MemberCommunities;
  readonly athletes: MemberAthletes;
  readonly teams: MemberTeams;
}): PitchShareTargetMembership {
  return {
    isMember(userId, targetType, targetId) {
      if (targetType === "COMMUNITY") {
        return attempt(() => deps.communities.requireMember(targetId, userId));
      }
      if (targetType === "ATHLETES") {
        return attempt(() => deps.athletes.requireMemberContent(userId, targetId));
      }
      return deps.teams.isActiveMember(targetId, userId);
    },
    canPromote(userId, athletesId) {
      return attempt(() => deps.athletes.requireFounderContent(userId, athletesId));
    },
    async canPin(userId, targetType, targetId) {
      return targetType === "TEAM" && (await deps.teams.canManageTeamEvents(targetId, userId));
    },
  };
}
