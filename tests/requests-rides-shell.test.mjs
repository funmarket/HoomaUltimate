import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const requestsPage = await readFile("packages/frontend/src/requests/RequestsPage.tsx", "utf8");
const fundraisingPage = await readFile(
  "packages/frontend/src/fundraising/FundraisingPage.tsx",
  "utf8",
);
const fundraisingCss = await readFile("packages/frontend/src/fundraising/fundraising.css", "utf8");
const helpTabs = await readFile("packages/frontend/src/requests/HelpTabs.tsx", "utf8");
const requestsApi = await readFile("packages/frontend/src/requests/api.ts", "utf8");
const requestCard = await readFile("packages/frontend/src/requests/RequestCard.tsx", "utf8");
const hoomaRouter = await readFile("apps/web/src/app/router/HoomaRouter.tsx", "utf8");
const ridesPage = await readFile("packages/frontend/src/rides/RidesPage.tsx", "utf8");
const rideGatewayPage = await readFile("packages/frontend/src/rides/RideGatewayPage.tsx", "utf8");
const rideOfferDetailPage = await readFile(
  "packages/frontend/src/rides/RideOfferDetailPage.tsx",
  "utf8",
);
const rideDestinationFields = await readFile(
  "packages/frontend/src/rides/RideDestinationFields.tsx",
  "utf8",
);
const rideApi = await readFile("packages/frontend/src/rides/api.ts", "utf8");
const rideCss = await readFile("packages/frontend/src/rides/rides.css", "utf8");

test("Requests shell composes the current Help surface without payment pretence", () => {
  assert.match(requestsPage, /export type RequestsPageTab = "requests" \| "donations"/);
  assert.match(requestsPage, /<HelpTabs tab=\{tab\}/);
  assert.doesNotMatch(requestsPage, /FundMe is not taking contributions yet/i);

  assert.match(helpTabs, /href:\s*"\/requests"/);
  assert.match(helpTabs, /href:\s*"\/requests\/fundme"/);
  assert.match(helpTabs, /href:\s*"\/requests\/donations"/);
  assert.match(helpTabs, /Donations/);
  assert.match(hoomaRouter, /path="\/requests\/donations"/);
  assert.match(hoomaRouter, /path="\/requests\/fundme" element=\{<FundraisingPage \/>\}/);
  assert.match(
    hoomaRouter,
    /path="\/requests\/fundme\/:fundraiserId" element=\{<FundraiserDetailPage \/>\}/,
  );
  assert.match(fundraisingPage, /className="page requests-page fundraising-page"/);
  assert.doesNotMatch(fundraisingCss, /(?:#[\da-f]{3,8}\b|\brgba?\s*\()/i);
  assert.match(fundraisingCss, /var\(--hooma-ui-accent\)/);
  assert.match(requestsPage, /Donations are not live yet/i);

  assert.doesNotMatch(requestsPage + helpTabs + requestCard, /fetch\(/);

  assert.match(requestsApi, /export function createRequestsApi/);
  assert.match(requestsApi, /\/api\/public\/v1\/requests/);
  assert.match(requestsApi, /\/api\/v1\/requests/);
  assert.doesNotMatch(
    requestsApi,
    /checkout|invoice|payment.?provider|\/contributions|\/donations/i,
  );
});
test("Ride surface uses real Ride APIs and no longer ships the old fake shell", async () => {
  assert.match(ridesPage, /export \{ RideGatewayPage, RidesPage \}/);
  const activity = await readFile("packages/frontend/src/rides/ride-activity-data.ts", "utf8");
  assert.match(rideGatewayPage, /<RideActivity/);
  assert.match(activity, /api\.products\.listOffers\(productQuery\)/);
  assert.match(activity, /api\.products\.listRequests\(productQuery\)/);
  assert.match(activity, /api\.listOffers\(query\)/);
  assert.match(activity, /api\.listRequests\(query\)/);
  assert.match(
    activity,
    /const query = \{ limit: input\.limit, \.\.\.\(cursor \? \{ cursor \} : \{\}\) \}/,
  );
  assert.match(rideOfferDetailPage, /getMyParticipation/);
  assert.match(rideOfferDetailPage, /getMeetingPoint/);
  assert.match(rideOfferDetailPage, /Request participation/);
  assert.match(rideOfferDetailPage, /Private meeting point/);
  assert.match(rideDestinationFields, /playApi\.openMatches\(\)/);
  assert.match(rideDestinationFields, /publicWatch\(\)/);
  assert.match(rideDestinationFields, /placesApi\s*\.\s*list\(\)/);
  assert.doesNotMatch(rideDestinationFields, /publicPlay\(\)/);
  assert.match(rideDestinationFields, /destination\.type !== "EVENT"/);
  assert.match(rideDestinationFields, /destination\.type !== "PLACE"/);
  assert.doesNotMatch(
    rideDestinationFields,
    /Promise\.all\(\[eventApi\.publicPlay\(\), eventApi\.publicWatch\(\), placesApi\.list\(\)\]\)/,
  );
  assert.doesNotMatch(rideDestinationFields, /Event ID|Place ID/);
  assert.doesNotMatch(rideCss, /page-banner__fallback-image--ride/);
  assert.match(rideGatewayPage, /placementId="RIDE_TOP"/);
  assert.doesNotMatch(rideGatewayPage, /RidePageBannerActions/);
  assert.match(rideCss, /\.ride-recent-card__media img \{[\s\S]*object-fit:\s*contain/);
  assert.match(rideApi, /\/api\/public\/v1\/rides\/\$\{kind\}/);
  assert.match(rideApi, /listPath\("offers"/);
  assert.match(rideApi, /\/api\/v1\/rides/);
  assert.match(rideApi, /replaceOfferVehiclePhoto/);
  assert.match(rideApi, /requestParticipation/);
  assert.match(rideApi, /participations\/me/);
  assert.doesNotMatch(rideGatewayPage, /Rides to matches and events will become available/);
  assert.doesNotMatch(rideGatewayPage, /does not list drivers/);
  assert.doesNotMatch(rideOfferDetailPage, /create bookings/);
  assert.doesNotMatch(rideOfferDetailPage, /navigator\.geolocation/);
  assert.doesNotMatch(rideGatewayPage + rideOfferDetailPage, /fetch\(/);
  assert.doesNotMatch(
    rideGatewayPage + rideOfferDetailPage,
    /FundMe|payment intent|checkout|invoice/i,
  );
});
