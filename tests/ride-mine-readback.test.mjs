import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [
  contracts,
  apiClient,
  routes,
  rideRepository,
  rideOfferOwnerRows,
  rideRequestRepository,
  rideParticipationRepository,
  rideOfferPublic,
  rideMineService,
] = await Promise.all([
  readFile("packages/contracts/src/rides.ts", "utf8"),
  readFile("packages/frontend/src/rides/api.ts", "utf8"),
  readFile("apps/api/src/modules/rides/trip/http/ride-trip.routes.ts", "utf8"),
  readFile(
    "apps/api/src/modules/rides/offers/infrastructure/prisma-ride-offer.repository.ts",
    "utf8",
  ),
  readFile("apps/api/src/modules/rides/offers/infrastructure/ride-offer-owner-rows.ts", "utf8"),
  readFile(
    "apps/api/src/modules/rides/requests/infrastructure/prisma-ride-request.repository.ts",
    "utf8",
  ),
  readFile(
    "apps/api/src/modules/rides/matching/infrastructure/prisma-ride-participation.repository.ts",
    "utf8",
  ),
  readFile("apps/api/src/modules/rides/offers/infrastructure/ride-offer-public.ts", "utf8"),
  readFile("apps/api/src/modules/rides/trip/application/ride-mine.service.ts", "utf8"),
]);

const minePage = (
  await Promise.all(
    [
      "RideMinePage.tsx",
      "mine/useRideMine.ts",
      "mine/ride-mine-model.ts",
      "mine/RideRecordCard.tsx",
      "mine/HistoryCards.tsx",
    ].map((file) => readFile(`packages/frontend/src/rides/${file}`, "utf8")),
  )
).join("\n");

test("Ride My Rides has a bounded authenticated server contract", () => {
  assert.match(contracts, /rideMineQuerySchema/);
  assert.match(
    contracts,
    /limit: z\.coerce\.number\(\)\.int\(\)\.min\(1\)\.max\(50\)\.default\(20\)/,
  );
  assert.match(contracts, /offerCursor/);
  assert.match(contracts, /requestCursor/);
  assert.match(contracts, /participationCursor/);
  assert.match(contracts, /rideMineSchema = z\.object\(\{/);
  assert.match(contracts, /rideMineOfferSchema = publicRideOfferSchema\.extend\(\{/);
  assert.match(contracts, /participationCount: z\.number\(\)\.int\(\)\.nonnegative\(\)/);
  assert.match(contracts, /offers: rideMineOfferListSchema/);
  assert.match(contracts, /requests: rideRequestForOwnerListSchema/);
  assert.match(contracts, /participations: rideParticipationForPassengerListSchema/);
});

test("Ride My Rides member route derives actor identity from auth", () => {
  assert.match(routes, /router\.get\(\s*"\/mine"/);
  assert.match(routes, /mine\.getMyRides\(getAuth\(request\)\.userId/);
  assert.doesNotMatch(
    routes,
    /driverUserId.*request\.body|requesterUserId.*request\.body|passengerUserId.*request\.body/,
  );
});

test("Ride My Rides repository queries stay Ride-owned and indexed actor fields", () => {
  assert.match(rideRepository, /listForDriver\(\s*driverUserId/);
  assert.match(rideRepository, /where: \{ driverUserId \}/);
  assert.match(rideRequestRepository, /listForRequester\(\s*requesterUserId/);
  assert.match(rideRequestRepository, /where: \{\s*requesterUserId,/);
  // The live-selection filter is the existing Request state, not a new field or table.
  assert.match(
    rideRequestRepository,
    /input\.selection === "active"[\s\S]*?status: "MATCHED"[\s\S]*?matchDayLeg: \{ not: null \}[\s\S]*?endpointPolicy: \{ not: null \}/,
  );
  assert.match(rideParticipationRepository, /listForPassenger\(\s*passengerUserId/);
  assert.match(rideParticipationRepository, /where: \{ passengerUserId \}/);
  assert.match(rideParticipationRepository, /rideOffer: \{ select: publicRideOfferSelect \}/);
  for (const repository of [rideRepository, rideRequestRepository, rideParticipationRepository]) {
    assert.doesNotMatch(
      repository,
      /db\.user\.|tx\.user\.|db\.userPresentation\.|tx\.userPresentation\./,
    );
  }
  const passengerSelect = rideParticipationRepository.slice(
    rideParticipationRepository.indexOf("const rideParticipationWithOfferSelect"),
    rideParticipationRepository.indexOf("type RideParticipationForPassengerRow"),
  );
  assert.doesNotMatch(passengerSelect, /meetingPoint|latitude|longitude/);
});

test("Ride My Rides offer summaries stay nested-bounded", () => {
  const listForDriverMethod = rideRepository.slice(
    rideRepository.indexOf("async listForDriver"),
    rideRepository.indexOf("async getPublic"),
  );
  assert.match(listForDriverMethod, /select: mineRideOfferSelect/);
  const mineOfferSelect = rideOfferPublic.slice(
    rideOfferPublic.indexOf("const mineRideOfferSelect"),
    rideOfferPublic.indexOf("export type MineRideOfferRow"),
  );
  assert.match(mineOfferSelect, /_count: \{ select: \{ participations: true \} \}/);
  assert.doesNotMatch(listForDriverMethod, /select: ownerRideOfferSelect/);
  assert.doesNotMatch(listForDriverMethod, /\.participations\.length/);
  assert.match(rideOfferOwnerRows, /participationCount: row\._count\.participations/);
  const mineOfferSchema = contracts.slice(
    contracts.indexOf("rideMineOfferSchema"),
    contracts.indexOf("rideMineOfferListSchema"),
  );
  assert.doesNotMatch(mineOfferSchema, /participations:/);
  assert.doesNotMatch(mineOfferSchema, /passengerUserId/);
  assert.doesNotMatch(minePage, /offer\.participations/);
  assert.match(minePage, /offer\.participationCount/);
});

test("Ride Mine service composes My Rides without browser memory or meeting point aggregate", () => {
  assert.match(rideMineService, /getMyRides\(actorUserId/);
  assert.match(rideMineService, /offers\.listForDriver\(actorUserId/);
  assert.match(rideMineService, /requests\.listForRequester\(actorUserId/);
  assert.match(rideMineService, /participations\.listForPassenger\(actorUserId/);
  const mineMethod = rideMineService.slice(rideMineService.indexOf("async getMyRides"));
  assert.doesNotMatch(mineMethod, /meetingPoints|getForAuthorizedViewer/);
  assert.doesNotMatch(mineMethod, /userPresentations|findByUserIds/);
});

test("Ride Mine UI reconstructs from API readback and never persists Ride IDs locally", () => {
  assert.match(apiClient, /getMyRides/);
  assert.match(apiClient, /\/mine\?/);
  assert.match(minePage, /api\s*\.getMyRides\(\{ limit: 20 \}\)/);
  assert.match(minePage, /My Offers/);
  assert.match(minePage, /My Requests/);
  assert.match(minePage, /My Trips/);
  assert.match(minePage, /My Responses/);
  assert.match(minePage, /RideCompensationBadge/);
  assert.match(minePage, /rideContextLabel\(offer\.context\)/);
  assert.doesNotMatch(minePage + apiClient, /localStorage|sessionStorage/);
  assert.doesNotMatch(minePage, /meetingPoint|latitude|longitude|Secret Gate/);
});
