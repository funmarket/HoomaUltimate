import assert from "node:assert/strict";
import test from "node:test";
import type { RideRequestResponse } from "@hooma/contracts/ride-request-responses";
import type { RideRequestRepository } from "../apps/api/src/modules/rides/application/ride-request.repository.js";
import type { RideCommunityMembershipReader } from "../apps/api/src/modules/rides/application/ride-community-membership.reader.js";
import type { UserPresentationReader } from "../apps/api/src/modules/identity/application/user-presentation.reader.js";
import type {
  RideRequestResponseRepository,
  RideRespondableRequest,
} from "../apps/api/src/modules/rides/application/ride-request-response.repository.js";
import { RideRequestResponseService } from "../apps/api/src/modules/rides/application/ride-request-response.service.js";

const at = new Date("2026-08-30T12:00:00.000Z").toISOString();

function createFixture(request: Partial<RideRespondableRequest> = {}, communityVisible = true) {
  const stored = new Map<string, RideRequestResponse>();
  let submits = 0;
  const base: RideRespondableRequest = {
    id: "request-1",
    requesterUserId: "requester-1",
    status: "OPEN",
    expiresAt: new Date(Date.now() + 60 * 60_000),
    audienceScope: "GLOBAL",
    matchDayLeg: "TO_GAME",
    endpointPolicy: null,
    ...request,
  };
  const responses = {
    getRespondableRequest: async () => base,
    getForDriver: async (_requestId: string, driverUserId: string) =>
      stored.get(driverUserId) ?? null,
    submit: async ({ driverUserId }: { driverUserId: string }) => {
      submits += 1;
      const response: RideRequestResponse = {
        id: `response-${driverUserId}`,
        rideRequestId: base.id,
        status: "OFFERED",
        createdAt: at,
        respondedAt: null,
      };
      stored.set(driverUserId, response);
      return response;
    },
  } as unknown as RideRequestResponseRepository;
  const requests = {
    getCommunityWhistleContext: async () => (communityVisible ? { communityId: "c-1" } : null),
  } as unknown as RideRequestRepository;
  const service = new RideRequestResponseService(
    responses,
    requests,
    {} as UserPresentationReader,
    {} as RideCommunityMembershipReader,
  );
  return { service, submits: () => submits };
}

const forbidden = (error: unknown) =>
  (error as { code?: string }).code === "RIDE_REQUEST_RESPONSE_FORBIDDEN";

test("an eligible driver saves one pending response and a duplicate submit returns it", async () => {
  const { service, submits } = createFixture();
  const first = await service.respond("driver-1", "request-1");
  assert.equal(first.status, "OFFERED");
  const again = await service.respond("driver-1", "request-1");
  assert.equal(again.id, first.id);
  assert.equal(submits(), 1);
  assert.deepEqual(await service.getMyResponseState("driver-1", "request-1"), {
    response: first,
    canRespond: false,
  });
});

test("the Request owner, ordinary Requests and Community outsiders cannot respond", async () => {
  await assert.rejects(createFixture().service.respond("requester-1", "request-1"), forbidden);
  await assert.rejects(
    createFixture({ matchDayLeg: null }).service.respond("driver-1", "request-1"),
    forbidden,
  );
  const community = createFixture({ audienceScope: "COMMUNITY" }, false);
  await assert.rejects(community.service.respond("outsider-1", "request-1"), forbidden);
  assert.equal(community.submits(), 0);
  assert.equal(
    (await community.service.getMyResponseState("outsider-1", "request-1")).canRespond,
    false,
  );
});
