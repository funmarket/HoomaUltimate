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
  return { service };
}

const canRespond = async (fixture: ReturnType<typeof createFixture>, userId: string) =>
  (await fixture.service.getMyResponseState(userId, "request-1")).canRespond;

test("the response state offers a lift only to eligible drivers and returns a saved response", async () => {
  const fixture = createFixture();
  assert.equal(await canRespond(fixture, "driver-1"), true);
  const saved = await fixture.service.respond("driver-1", "request-1");
  assert.equal(saved.status, "OFFERED");
  assert.deepEqual(await fixture.service.getMyResponseState("driver-1", "request-1"), {
    response: saved,
    canRespond: false,
  });
});

test("the response state hides the offer from the owner, ordinary Requests and Community outsiders", async () => {
  assert.equal(await canRespond(createFixture(), "requester-1"), false);
  assert.equal(await canRespond(createFixture({ matchDayLeg: null }), "driver-1"), false);
  assert.equal(
    await canRespond(createFixture({ audienceScope: "COMMUNITY" }, false), "outsider-1"),
    false,
  );
});
