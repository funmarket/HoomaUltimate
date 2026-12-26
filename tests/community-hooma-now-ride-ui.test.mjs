import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (file) => readFile(file, "utf8");
const frontend = (file) => read(`packages/frontend/src/${file}`);
const hooma = await frontend("communities/HoomaPage.tsx");
const athletes = await frontend("athletes/AthletesPages.tsx");
const model = await frontend("discovery/community-now-model.ts");
const sources = await frontend("discovery/useCommunityNowSources.ts");
const cards = await frontend("discovery/CommunityNowCard.tsx");
const detail =
  (await frontend("rides/RideRequestDetailPage.tsx")) +
  (await frontend("rides/request-detail/useRequestDetail.ts"));
const roomApi = await frontend("rides/community-interaction-api.ts");
const room = await frontend("whistle/HoomaWhistleBoard.tsx");
const frontendApi = await frontend("api.ts");

test("each community entry has an independent board below its header", async () => {
  for (const [page, kind, whistle, entry] of [
    [hooma, "HOOMA", "HoomaWhistleBoard", "communities"],
    [athletes, "ATHLETES", "AthletesWhistleBoard", "athletes"],
  ]) {
    assert.equal([...page.matchAll(/<CommunityNowBoard\b/g)].length, 1);
    assert.match(page, new RegExp(`<CommunityNowBoard[\\s\\S]*?kind: "${kind}"`));
    assert.match(page, new RegExp(`<div className="hooma-lane--content">\\s*<${whistle}\\b`));
    assert.doesNotMatch(page, /community-now-pair/);
    assert.doesNotMatch(
      page,
      /<GroupPlayMatchLinks|<PitchGroupBookingCards|<CommunityHoomaNowSection/,
    );
    assert.match(
      await frontend(`entries/${entry}.ts`),
      /import "\.\.\/discovery\/community-now\.css"/,
    );
  }
  assert.match(hooma, /<CommunityNowBoard[\s\S]*?t\("neighborhoodHq"\)[\s\S]*?<HoomaWhistleBoard/);
  assert.match(
    athletes,
    /<CommunityNowBoard[\s\S]*?<AthletesCalendar[\s\S]*?<AthletesPhotoBoard[\s\S]*?<AthletesWhistleBoard/,
  );
});

test("community routes do not mount or fetch account-wide Ride activity", () => {
  for (const page of [hooma, athletes]) {
    assert.doesNotMatch(
      page,
      /CommunityActiveRides|useActiveRides|getMyRides|getMyRequestResponses/,
    );
  }
});

test("Open Ride links to the exact request with the selected community", () => {
  assert.match(
    model,
    /\/rides\/requests\/\$\{encodeURIComponent\(item\.id\)\}\?community=\$\{encodeURIComponent\(item\.communityId\)\}/,
  );
  assert.match(cards, /href=\{card\.openRideHref\}/);
  assert.doesNotMatch(cards, /RideRequestResponsePanel|RideWhistleBoard|exactPickup/);
});

test("only scoped Ride detail checks fresh community interaction permission", async () => {
  assert.match(detail, /query\.get\("community"\)/);
  assert.match(
    detail,
    /const kind = query\.get\("kind"\) === "ATHLETES" \? "ATHLETES" : undefined/,
  );
  assert.match(detail, /kind=\{kind\}/);
  assert.match(
    detail,
    /if \(\s*signedIn &&\s*communityId !== null &&\s*publicResult\.status === "fulfilled" &&\s*publicResult\.value\.status === "OPEN"\s*\) \{\s*const \{ expiresAt \} = publicResult\.value;\s*void getRideRequestCommunityInteraction\(transport, communityId, requestId, signal, kind\)/,
  );
  assert.match(
    roomApi,
    /\/api\/v1\/rides\/communities\/\$\{encodeURIComponent\(communityId\)\}\/requests/,
  );
  assert.match(roomApi, /\/interaction\$\{kind \? "\?kind=ATHLETES" : ""\}/);
  assert.match(
    await read("apps/api/src/modules/rides/requests/http/ride-community-interaction.routes.ts"),
    /service\.getRequestInteraction\(\s*getAuth\(request\)\.userId,\s*String\(request\.params\.communityId\),\s*String\(request\.params\.requestId\),\s*rideCommunityKindSchema\.optional\(\)\.parse\(request\.query\.kind\)/,
  );
});

test("scoped Ride detail uses the canonical request Whistle context", () => {
  assert.match(detail, /rideRequestId=\{requestId\}/);
  assert.match(detail, /canCompose=\{detail\.whistleRoom\.canWhistle\}/);
  assert.match(room, /contextType="RIDE"/);
  assert.match(room, /api\.whistles\.ride\(contextId\)/);
  assert.match(room, /api\.whistles\.sendToRide\(contextId, body\)/);
  assert.match(
    frontendApi,
    /\/api\/v1\/whistles\/contexts\/RIDE\/\$\{encodeURIComponent\(rideRequestId\)\}/,
  );
  assert.doesNotMatch(frontendApi, /sendToRide[\s\S]*\/api\/v1\/whistles\/users\//);
});

test("the community board uses scoped Ride reads and live expiry filtering", () => {
  assert.match(sources, /listCommunityBoardRequests/);
  assert.match(sources, /startRideDiscoveryRefresh/);
  assert.match(sources, /updateCutoffs/);
  assert.doesNotMatch(sources, /listCommunityRequests\(/);
});

test("the protected Home feed does not infer Ride-only expiry UI from generic endsAt", async () => {
  const feed = await read("packages/ui/src/home/HoomaNowFeed.tsx");
  assert.doesNotMatch(feed, /Live until expiry|hooma-now-card__ride-expiry/);
  assert.match(feed, /detailRows/);
});

test("the community carousel uses scoped, native, phone-width scrolling", async () => {
  const style = await frontend("discovery/community-now.css");
  assert.match(style, /grid-auto-columns:\s*100%/);
  assert.match(style, /scroll-snap-type:\s*inline mandatory/);
  assert.match(style, /\.community-now__rail\s*\{[^}]*padding:\s*0;/);
  assert.doesNotMatch(style, /scroll-padding-inline/);
  assert.doesNotMatch(style, /!important|touch-action:\s*none/);
});
