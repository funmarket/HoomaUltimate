import { PrismaClient } from "@prisma/client";

export {
  Prisma,
  PrismaClient,
  PlatformRole,
  OutboxStatus,
  PlaceDiscoveryKind,
} from "@prisma/client";
export { lockPitchResourceRow } from "./pitch-resource-lock.js";
export type { LockedPitchResourceRow } from "./pitch-resource-lock.js";
export { pitchRentalQuoteFactsSelect } from "./pitch-rental-quote-projection.js";
export type { PitchRentalQuoteFactsRow } from "./pitch-rental-quote-projection.js";
export { activeGroupMemberPage } from "./group-audience.js";
export type { GroupAudienceType } from "./group-audience.js";
export {
  MAX_PUBLIC_RECIPIENT_CANDIDATES,
  activeCommunityMemberWhere,
  communityRequestAudienceWhere,
  createRideEligibility,
} from "./ride-eligibility.js";
export type {
  RideEligibility,
  RideEligibilityDatabase,
  RideLiveSelectionCounterpart,
  RidePublicActorAuthorization,
} from "./ride-eligibility.js";

let singleton: PrismaClient | undefined;

export function getDatabaseClient(): PrismaClient {
  singleton ??= new PrismaClient();
  return singleton;
}

export type HelpRequestExpiryDatabase = Pick<PrismaClient, "helpRequest">;

export async function expireDueHelpRequests(
  database: HelpRequestExpiryDatabase,
  now: Date,
): Promise<number> {
  const result = await database.helpRequest.updateMany({
    where: {
      status: { in: ["OPEN", "IN_PROGRESS"] },
      expiresAt: { not: null, lte: now },
    },
    data: { status: "EXPIRED" },
  });
  return result.count;
}

export async function disconnectDatabase(): Promise<void> {
  if (!singleton) return;
  await singleton.$disconnect();
  singleton = undefined;
}

export { utcTimestamp } from "./utc-timestamp.js";

export { teamCapabilityTeamFilters, teamCapabilityUserWhere } from "./team-eligibility.js";

export { trackedTeamGameReport } from "./officiating-team-game-activity.js";

export { occupiedPlayRsvpStatuses, openPlayCapacitySql } from "./play-discovery.js";
