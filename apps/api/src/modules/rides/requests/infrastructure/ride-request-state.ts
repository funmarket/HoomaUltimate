import type {
  RideEndpointPolicy,
  RideMatchDayLeg,
  RideRequestAudienceScope,
  RideRequestStatus,
} from "@hooma/contracts/rides";
import { Prisma } from "@hooma/database";
import { assertRideRequestStatusTransition } from "../../shared/domain/ride-policy.js";

/** The one lock behind selection, cancellation, completion and edits of a Request. */
export async function lockRideRequest(
  tx: Prisma.TransactionClient,
  rideRequestId: string,
): Promise<{
  readonly id: string;
  readonly requesterUserId: string;
  readonly status: RideRequestStatus;
  readonly expiresAt: Date;
  readonly audienceScope: RideRequestAudienceScope;
  readonly invitedDriverUserId: string | null;
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly endpointPolicy: RideEndpointPolicy | null;
} | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      requesterUserId: string;
      status: RideRequestStatus;
      expiresAt: Date;
      audienceScope: RideRequestAudienceScope;
      invitedDriverUserId: string | null;
      matchDayLeg: RideMatchDayLeg | null;
      endpointPolicy: RideEndpointPolicy | null;
    }>
  >(
    Prisma.sql`SELECT id, "requesterUserId" AS "requesterUserId", status, "expiresAt" AS "expiresAt", "audienceScope" AS "audienceScope", "invitedDriverUserId" AS "invitedDriverUserId", "matchDayLeg" AS "matchDayLeg", "endpointPolicy" AS "endpointPolicy" FROM "RideRequest" WHERE id = ${rideRequestId} FOR UPDATE`,
  );
  return rows[0] ?? null;
}

/** Moves a locked Request to MATCHED once matching has recorded the selected driver. */
export async function markRideRequestMatched(
  tx: Prisma.TransactionClient,
  request: { readonly id: string; readonly status: RideRequestStatus },
): Promise<void> {
  assertRideRequestStatusTransition(request.status, "MATCHED");
  await tx.rideRequest.update({
    where: { id: request.id },
    data: { status: "MATCHED" },
    select: { id: true },
  });
}
