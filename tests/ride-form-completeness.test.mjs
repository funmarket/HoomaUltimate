import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const requestPayload = await readFile(
  "packages/frontend/src/rides/ride-request-payload.ts",
  "utf8",
);
const offerPayload = await readFile("packages/frontend/src/rides/ride-offer-payload.ts", "utf8");
const shortcutSpecs = await readFile("packages/frontend/src/rides/shortcut-specs.ts", "utf8");
const featureGrid = await readFile("packages/frontend/src/rides/RideFeatureGrid.tsx", "utf8");
// The offer form is one engine: the page plus its draft hook.
const offerCreatePage = (
  await Promise.all(
    ["RideOfferCreatePage.tsx", "use-ride-offer-draft.ts", "RideOfferPanels.tsx"].map((file) =>
      readFile(`packages/frontend/src/rides/${file}`, "utf8"),
    ),
  )
).join("\n");
// The request form is one engine: the page plus its draft hook, audience hook, pickup hook and sections.
const requestCreatePage = (
  await Promise.all(
    [
      "RideRequestCreatePage.tsx",
      "use-ride-request-draft.ts",
      "use-ride-request-audience.ts",
      "use-pick-me-up-pickup.ts",
      "RideRequestPickupSections.tsx",
      "RideRequestPanels.tsx",
    ].map((file) => readFile(`packages/frontend/src/rides/${file}`, "utf8")),
  )
).join("\n");
const compensationFields = await readFile(
  "packages/frontend/src/rides/RideCompensationFields.tsx",
  "utf8",
);
const destinationFields = await readFile(
  "packages/frontend/src/rides/RideDestinationFields.tsx",
  "utf8",
);
const gatewayPage = await readFile("packages/frontend/src/rides/RideGatewayPage.tsx", "utf8");
const offersPage = await readFile("packages/frontend/src/rides/RideOffersPage.tsx", "utf8");
const offerCard = await readFile("packages/frontend/src/rides/RideOfferCard.tsx", "utf8");
const moneyHelper = await readFile("packages/frontend/src/rides/ride-money.ts", "utf8");
const contextSelector = await readFile(
  "packages/frontend/src/rides/RideContextSelector.tsx",
  "utf8",
);
const rideApi = await readFile("packages/frontend/src/rides/api.ts", "utf8");
const ridesCss = await readFile("packages/frontend/src/rides/rides.css", "utf8");
const rideMobileCss = await readFile("packages/frontend/src/rides/rides-mobile.css", "utf8");
// My Rides is one engine: the page, its data hook and its category panels.
const rideMinePage = (
  await Promise.all(
    ["RideMinePage.tsx", "use-ride-mine.ts", "RideMinePanels.tsx"].map((file) =>
      readFile(`packages/frontend/src/rides/${file}`, "utf8"),
    ),
  )
).join("\n");
const webRouter = await readFile("apps/web/src/app/router/HoomaRouter.tsx", "utf8");

test("Ride create forms build explicit context compensation and audience contract input", () => {
  assert.match(offerCreatePage, /context:\s*rideContext/);
  assert.match(offerPayload, /context:\s*draft\.context/);
  assert.match(offerPayload, /compensationTerms:\s*buildRideOfferCompensationTerms/);
  assert.match(requestCreatePage, /rideContext/);
  assert.match(requestPayload, /context:\s*draft\.context/);
  assert.match(requestPayload, /compensationTerms:\s*buildRideRequestCompensationTerms/);
  assert.match(requestPayload, /buildRideRequestAudience\(/);
  assert.match(requestPayload, /scope:\s*"GLOBAL"/);
  assert.match(requestPayload, /selection:\s*"ONE"/);
  assert.match(requestPayload, /selection:\s*"ALL_CURRENT"/);
  assert.doesNotMatch(`${requestCreatePage}${requestPayload}`, /communityIds/);
  assert.doesNotMatch(
    `${offerCreatePage}${offerPayload}`,
    /compensationTerms:\s*\{\s*type:\s*"FREE"\s*\}/,
  );
  assert.doesNotMatch(
    `${requestCreatePage}${requestPayload}`,
    /compensationTerms:\s*\{\s*type:\s*"FREE"\s*\}/,
  );
});

test("Ride request Share with is one labelled select with exactly three writable audience choices", () => {
  assert.match(requestCreatePage, />SHARE WITH</);
  assert.equal((requestCreatePage.match(/Who should see this Ride request\?/g) ?? []).length, 0);
  assert.match(requestCreatePage, /<span>Share with<\/span>\s*<select/);
  assert.match(requestCreatePage, /<option value="GLOBAL">Everyone<\/option>/);
  assert.match(requestCreatePage, /<option value="ONE"[^>]*>\s*One of my HOOMAs\s*<\/option>/);
  assert.match(requestCreatePage, /<option value="ALL_CURRENT"[^>]*>\s*All my HOOMAs\s*<\/option>/);
  assert.doesNotMatch(
    requestCreatePage,
    /type="radio"|ride-audience-choice|name="ride-request-audience"/,
  );
  // Both Ride stylesheets: the retired card rules must survive in neither the base nor the mobile sheet.
  assert.doesNotMatch(
    `${ridesCss}\n${rideMobileCss}`,
    /ride-audience-choice|ride-request-audience/,
  );
  assert.match(requestCreatePage, /Choose one HOOMA/);
  assert.doesNotMatch(
    requestCreatePage,
    /setSelectedCommunityId\(\(current\) =>\s*current && rows/,
  );
});

test("Ride audience choices never fall back to Everyone or another HOOMA", () => {
  assert.doesNotMatch(requestCreatePage, /setAudienceChoice\("GLOBAL"\)/);
  assert.doesNotMatch(requestCreatePage, /memberships\[0\]\?\.id/);
  assert.match(requestCreatePage, /membershipsFailed/);
});

test("Ride request success copy keeps one canonical request across audience choices", () => {
  assert.match(requestCreatePage, /Your Ride request is live/);
  assert.match(requestCreatePage, /HOOMA NOW for/);
  assert.match(requestCreatePage, /HOOMAs\./);
  assert.doesNotMatch(requestCreatePage, /requests created/i);
});

test("Ride owners can edit the same Offer and Request from My Rides", () => {
  assert.match(rideMinePage, /My Offers/);
  assert.match(rideMinePage, /\/rides\/offers\/\$\{offer\.id\}\/edit/);
  assert.match(rideMinePage, /My Requests/);
  assert.match(rideMinePage, /\/rides\/requests\/\$\{request\.id\}\/edit/);
  assert.match(rideApi, /updateOffer:/);
  assert.match(rideApi, /method:\s*"PATCH"/);
  assert.match(rideApi, /updateRequest:/);
  assert.match(offerCreatePage, /\.manageOffer\(offerId\)/);
  assert.match(offerCreatePage, /api\.updateOffer\(\s*offerId,/);
  assert.match(requestCreatePage, /\.manageRequest\(requestId\)/);
  assert.match(requestCreatePage, /api\.updateRequest\(\s*requestId/);
  assert.match(webRouter, /\/rides\/offers\/:offerId\/edit/);
  assert.match(webRouter, /\/rides\/requests\/:requestId\/edit/);
});

test("Ride request edit preserves saved Community audience unless the owner changes it", () => {
  assert.match(requestCreatePage, /audienceDirty/);
  assert.match(requestCreatePage, /editing && !audienceDirty/);
  assert.match(requestCreatePage, /audienceDirty \? audience : null/);
});

test("Ride compensation fields are shared, mode-aware, and prevent stale cash submission", () => {
  assert.match(compensationFields, /mode:\s*"offer" \| "request"/);
  assert.match(compensationFields, /Free ride/);
  assert.match(compensationFields, /Charge cash/);
  assert.match(compensationFields, /No cash offer/);
  assert.match(compensationFields, /Offer cash/);
  assert.match(compensationFields, /PER_SEAT/);
  assert.match(compensationFields, /TOTAL/);
  assert.match(compensationFields, /return \{ type: "FREE" \}/);
  assert.match(compensationFields, /amountToMinorUnits/);
  assert.match(compensationFields, /compensationFormStateFromTerms/);
  assert.doesNotMatch(compensationFields, /parseFloat|Math\.round\(.*\*|Number\(amount/);
});

test("Ride context journey is explicit; create forms show no Matchday/Anywhere selector", () => {
  assert.match(gatewayPage, /contextQuery\(copy\.context\)/);
  // The banner no longer offers Request a Ride: the five-card grid is the journey-selection entry.
  assert.doesNotMatch(gatewayPage, /ride-banner-action--wide/);
  // Share a Seat (the ordinary offer) lives in the Share a Ride panel; it keeps the same
  // context-scoped navigation and the gateway passes its context into the grid.
  assert.match(featureGrid, /href=\{`\/rides\/offers\/new\$\{scopedQuery\}`\}/);
  assert.match(featureGrid, /contextQuery\(context\)/);
  assert.match(gatewayPage, /<RideFeatureGrid \{\.\.\.\(context \? \{ context \} : \{\}\)\} \/>/);
  assert.match(gatewayPage, /href=\{`\/rides\/offers\$\{scopedQuery\}`\}/);
  assert.match(gatewayPage, /actionHref=\{`\/rides\/offers\$\{scopedQuery\}`\}/);
  // The Matchday/Anywhere choice is obsolete on create forms: no page renders RideContextSelector.
  assert.doesNotMatch(offerCreatePage, /RideContextSelector\b.*\/>|<RideContextSelector/);
  assert.doesNotMatch(requestCreatePage, /<RideContextSelector/);
  assert.doesNotMatch(offerCreatePage, /Ride type/);
  assert.doesNotMatch(requestCreatePage, /Ride type/);
  assert.match(offerCreatePage, /publicMapNotice/);
  assert.doesNotMatch(requestCreatePage, /publicMapNotice/);
  assert.match(
    contextSelector,
    /return value === "GENERAL" \|\| value === "MATCHDAY" \? value : undefined/,
  );
  assert.match(contextSelector, /return rideContextFromQuery\(\) \?\? "GENERAL"/);
  assert.doesNotMatch(contextSelector, /RIDE_CONTEXTS|export function RideContextSelector/);
  assert.match(offerCreatePage, /initialRideContext\(\)/);
  assert.match(requestCreatePage, /initialRideContext\(\)/);
  assert.match(offerCreatePage, /\/rides\/offers/);
  assert.match(requestCreatePage, /\/rides/);
});

test("Ride offer list reads explicit context query while generic offers stay unfiltered", () => {
  assert.match(contextSelector, /rideContextFromQuery/);
  assert.match(offersPage, /const rideContext = rideContextFromQuery\(\)/);
  assert.match(offersPage, /listOffers\(\s*\{\s*limit: 30,/);
  assert.match(offersPage, /\.\.\.\(rideContext \? \{ context: rideContext \} : \{\}\)/);
  assert.match(offersPage, /actionHref=\{`\/rides\/offers\/new\$\{scopedQuery\}`\}/);
});

test("an ordinary destination is one Address or approved place field; Event choice stays policy-scoped", () => {
  // Ordinary destinations offer no Event type choice and no type dropdown.
  assert.match(destinationFields, /function OrdinaryDestination/);
  assert.match(destinationFields, /destinationLabel = "Address or approved place"/);
  assert.match(destinationFields, /export function AddressField/);
  assert.doesNotMatch(destinationFields, /<span>Destination type<\/span>/);
  assert.doesNotMatch(destinationFields, /eventDestinationEnabled/);
  assert.doesNotMatch(destinationFields, /<datalist/);
  // The suggestion panel reads the approved place list; the map picker is the existing one.
  assert.match(destinationFields, /useApprovedPlaces\("places"\)/);
  assert.match(destinationFields, /Search entered address/);
  assert.match(destinationFields, /import\("\.\.\/maps\/OsmLocationPicker"\)/);
  // Football-scoped Watch events remain a Match Day policy choice.
  assert.match(destinationFields, /pitchOrStadium \? "Watch football event"|Watch football event/);
  assert.match(destinationFields, /source="watch"/);
});

test("Ride compensation presentation uses deterministic currency exponents", () => {
  assert.match(moneyHelper, /SUPPORTED_CASH_CURRENCIES/);
  assert.match(moneyHelper, /currencyMinorUnitExponent/);
  assert.match(moneyHelper, /amountToMinorUnits/);
  assert.match(moneyHelper, /minorUnitsToAmountLabel/);
  assert.match(moneyHelper, /minorUnitsToAmountInput/);
  assert.doesNotMatch(moneyHelper, /CashCurrency \| string/);
  assert.doesNotMatch(moneyHelper, /: 2;/);
  assert.match(offerCard, /RideCompensationBadge/);
});

test("On My Way is the only GENERAL offer preset; retired Split Gas and Ride Services are gone", () => {
  assert.ok(
    featureGrid.includes('href: "/rides/offers/new?context=GENERAL&shortcut=on-my-way"'),
    "On My Way must link to the existing offer create page with GENERAL context",
  );
  // Each shortcut states its purpose once, in the page header; no in-form guidance paragraph.
  assert.ok(offerCreatePage.includes("OFFER_SHORTCUT_COPY"));
  assert.ok(shortcutSpecs.includes('"on-my-way",'));
  assert.doesNotMatch(offerCreatePage, /shortcutGuide/);
  assert.doesNotMatch(offerCreatePage, /TRIP<\/p>/);
  assert.ok(offerCreatePage.includes("createAnotherHref"));
  assert.match(offerCreatePage, /<RideCompensationFields\s+mode="offer"/);
  // The Split the cost preset is form-only and offered on a new Share a Seat form alone.
  assert.match(offerCreatePage, /splitTotal=\{!editing && shortcut === ""\}/);
  // Retired shortcuts leave no card, role switch, preset, copy or prompt behind in either form.
  for (const source of [featureGrid, offerCreatePage, requestCreatePage, shortcutSpecs]) {
    assert.doesNotMatch(source, /split-gas|ride-services|Split Gas|SPLIT_GAS|Ride Services/);
  }
});

test("HOOMA Places is a GENERAL request shortcut with Ride To and Pick Up From modes", async () => {
  assert.ok(
    featureGrid.includes('href: "/rides/request?context=GENERAL&shortcut=hooma-places"'),
    "HOOMA Places must link to the existing request form",
  );
  assert.ok(requestCreatePage.includes('"Ride To HOOMA Places"'));
  assert.ok(requestCreatePage.includes('"Pick Up From HOOMA Places"'));
  // Ride To: destination is preset to an approved place and the type selector is hidden.
  assert.ok(requestCreatePage.includes("destinationPolicy={destinationPolicy}"));
  assert.ok(requestCreatePage.includes('"placeOrEvent"'));
  assert.ok(destinationFields.includes('destinationPolicy === "placeOrEvent"'));
  // Pick Up From: one approved-place pickup selector replaces the free pickup area and map picker.
  assert.ok(requestCreatePage.includes("label={placeLabel}"));
  assert.ok(requestCreatePage.includes("requireCoordinates"));
  assert.ok(requestCreatePage.includes("pickupFromPlace(place)"));
  // The shared selector reads the existing public place list and never a second catalogue.
  const selector = await readFile(
    "packages/frontend/src/rides/RideApprovedPlaceSelect.tsx",
    "utf8",
  );
  assert.ok(selector.includes("createPlacesApi"));
  assert.ok(selector.includes("createPitchApi"));
});

test("Match Day Ride offers To The Game and Off The Game with restricted place choices", () => {
  assert.ok(
    featureGrid.includes('href: "/rides/request?context=MATCHDAY&shortcut=match-day"'),
    "Match Day Ride must link to the existing MATCHDAY request form with its shortcut",
  );
  assert.ok(requestCreatePage.includes('label="Match Day direction"'));
  assert.ok(requestCreatePage.includes('{ id: "TO", title: "To The Game" }'));
  assert.ok(requestCreatePage.includes('{ id: "FROM", title: "Off The Game" }'));
  assert.ok(requestCreatePage.includes('{ id: "PLACE", title: "HOOMA Pitches" }'));
  assert.ok(requestCreatePage.includes('{ id: "EVENT", title: "Watch football event" }'));
  assert.ok(requestCreatePage.includes('{ id: "MANUAL", title: "Stadium" }'));
  // To The Game restricts the destination to a venue policy; Off The Game restricts pickup.
  assert.ok(requestCreatePage.includes('"pitchOrStadium"'));
  assert.ok(destinationFields.includes("function PitchOrStadiumDestination"));
  assert.ok(destinationFields.includes('source="pitches"'));
  assert.ok(destinationFields.includes('source="watch"'));
  assert.ok(destinationFields.includes('label="Stadium name or location"'));
});
