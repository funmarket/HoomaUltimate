import assert from "node:assert/strict";
import test from "node:test";
import type { RideRequestResponse } from "@hooma/contracts/ride-request-responses";
import type { RideRequestRepository } from "../apps/api/src/modules/rides/requests/application/ride-request.repository.js";
import type { UserPresentationReader } from "../apps/api/src/modules/identity/application/user-presentation.reader.js";
import type {
  RideRequestResponseRepository,
  RideRespondableRequest,
} from "../apps/api/src/modules/rides/matching/application/ride-request-response.repository.js";
import { RideRequestResponseService } from "../apps/api/src/modules/rides/matching/application/ride-request-response.service.js";

const at = new Date("2026-08-30T12:00:00.000Z").toISOString();

function createFixture(request: Partial<RideRespondableRequest> = {}, communityVisible = true) {
  const stored = new Map<string, RideRequestResponse>();
  const base: RideRespondableRequest = {
    id: "request-1",
    requesterUserId: "requester-1",
    status: "OPEN",
    expiresAt: new Date(Date.now() + 60 * 60_000),
    desiredDepartureAt: new Date("2026-12-09T17:16:00.000Z"),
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
        meetingPointShared: false,
        driverConfirmedPickupAt: null,
        passengerConfirmedPickupAt: null,
      };
      stored.set(driverUserId, response);
      return response;
    },
  } as unknown as RideRequestResponseRepository;
  const requests = {
    getCommunityWhistleContext: async () =>
      communityVisible ? { requesterUserId: "requester-1" } : null,
  } as unknown as RideRequestRepository;
  const service = new RideRequestResponseService(responses, requests, {} as UserPresentationReader);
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
    selectionLive: false,
    requestedDepartureAt: null,
    matchDayLeg: null,
    endpointPolicy: null,
    teams: null,
    sharedPickup: null,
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

test("the selected driver's state is live only while the Request is MATCHED, whatever the clock says", async () => {
  const accepted = (status: RideRespondableRequest["status"], expiresAt: Date) => {
    const fixture = createFixture({ status, expiresAt });
    const responses = (fixture.service as unknown as { responses: RideRequestResponseRepository })
      .responses;
    responses.getForDriver = async () => ({
      id: "response-1",
      rideRequestId: "request-1",
      status: "ACCEPTED",
      createdAt: at,
      respondedAt: at,
      meetingPointShared: true,
    });
    responses.getSharedPickup = async () => ({
      label: "Pickup",
      latitude: 1,
      longitude: 2,
      sharedAt: new Date(1000),
    });
    return fixture.service.getMyResponseState("driver-1", "request-1");
  };
  const past = new Date(Date.now() - 60_000);
  const live = await accepted("MATCHED", past);
  assert.equal(live.selectionLive, true);
  // The selected driver gets the saved requested time, in the same ISO form as every other timestamp.
  assert.equal(live.requestedDepartureAt, "2026-12-09T17:16:00.000Z");
  // And the direction enums only (no pickup, place or event), so the card can name the Request type.
  assert.equal(live.matchDayLeg, "TO_GAME");
  assert.equal(live.endpointPolicy, null);
  assert.deepEqual(live.sharedPickup, { label: "Pickup", latitude: 1, longitude: 2 });
  for (const status of ["COMPLETED", "CANCELLED", "EXPIRED"] as const) {
    const closed = await accepted(status, past);
    assert.equal(closed.selectionLive, false, status);
    assert.equal(closed.requestedDepartureAt, null, status);
    assert.equal(closed.matchDayLeg, null, status);
    assert.equal(closed.endpointPolicy, null, status);
    // A closed selection never carries the pickup, even if a stale consent were still stored.
    assert.equal(closed.sharedPickup, null, status);
  }
});

test("the owner shares and revokes through the repository with the authenticated actor only", async () => {
  const calls: unknown[] = [];
  const responses = {
    setMeetingPointShared: async (input: unknown) => {
      calls.push(input);
      return {} as RideRequestResponse;
    },
  } as unknown as RideRequestResponseRepository;
  const service = new RideRequestResponseService(
    responses,
    {} as RideRequestRepository,
    {} as UserPresentationReader,
  );
  await service.shareMeetingPoint("owner-1", "request-1", "response-1");
  await service.revokeMeetingPoint("owner-1", "request-1", "response-1");
  assert.deepEqual(calls, [
    {
      rideRequestId: "request-1",
      responseId: "response-1",
      requesterUserId: "owner-1",
      shared: true,
    },
    {
      rideRequestId: "request-1",
      responseId: "response-1",
      requesterUserId: "owner-1",
      shared: false,
    },
  ]);
});

test("the private Whistle opens only through the repository's live-selection decision", async () => {
  const asked: unknown[] = [];
  const responses = {
    canUseCoordination: async (input: unknown) => {
      asked.push(input);
      return (input as { viewerUserId: string }).viewerUserId === "driver-1";
    },
  } as unknown as RideRequestResponseRepository;
  const service = new RideRequestResponseService(
    responses,
    {} as RideRequestRepository,
    {} as UserPresentationReader,
  );
  await service.requireResponseWhistle("driver-1", "response-1");
  await assert.rejects(service.requireResponseWhistle("stranger-1", "response-1"), {
    code: "RIDE_REQUEST_RESPONSE_WHISTLE_FORBIDDEN",
  });
  assert.deepEqual(asked[0], { responseId: "response-1", viewerUserId: "driver-1" });
});
