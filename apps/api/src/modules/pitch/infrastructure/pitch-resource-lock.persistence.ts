import { Prisma } from "@hooma/database";
import { lockActiveVerifiedPlaceOwner } from "../../places/boundary/pitch-owner-authority.persistence.js";

export type ApprovedPitchOwnerLockOutcome =
  | { readonly kind: "OWNER_REQUIRED" }
  | { readonly kind: "APPROVED_PITCH_REQUIRED" }
  | { readonly kind: "LOCKED"; readonly pitchCapabilityId: string };

export type PitchResourceRowLockOutcome =
  | { readonly kind: "RESOURCE_NOT_FOUND" }
  | { readonly kind: "RESOURCE_ARCHIVED" }
  | { readonly kind: "LOCKED" };

export async function lockApprovedPitchForVerifiedOwner(
  tx: Prisma.TransactionClient,
  placeId: string,
  userId: string,
): Promise<ApprovedPitchOwnerLockOutcome> {
  if (!(await lockActiveVerifiedPlaceOwner(tx, placeId, userId))) return { kind: "OWNER_REQUIRED" };
  const capabilities = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id"
    FROM "PlaceCapability"
    WHERE "placeId" = ${placeId}
      AND "kind" = 'PITCH'
      AND "status" = 'APPROVED'
    FOR UPDATE
  `);
  const pitchCapabilityId = capabilities[0]?.id;
  return pitchCapabilityId
    ? { kind: "LOCKED", pitchCapabilityId }
    : { kind: "APPROVED_PITCH_REQUIRED" };
}

export async function lockPitchResourceForMutation(
  tx: Prisma.TransactionClient,
  pitchCapabilityId: string,
  resourceId: string,
): Promise<PitchResourceRowLockOutcome> {
  const rows = await tx.$queryRaw<Array<{ id: string; archivedAt: Date | null }>>(Prisma.sql`
    SELECT "id", "archivedAt"
    FROM "PitchResource"
    WHERE "id" = ${resourceId}
      AND "pitchCapabilityId" = ${pitchCapabilityId}
    FOR UPDATE
  `);
  if (!rows.length) return { kind: "RESOURCE_NOT_FOUND" };
  if (rows[0]!.archivedAt) return { kind: "RESOURCE_ARCHIVED" };
  return { kind: "LOCKED" };
}
