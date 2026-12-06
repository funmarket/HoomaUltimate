import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const featureGrid = await readFile("packages/frontend/src/rides/RideFeatureGrid.tsx", "utf8");
const offerCreatePage = await readFile(
  "packages/frontend/src/rides/RideOfferCreatePage.tsx",
  "utf8",
);
const requestCreatePage = await readFile(
  "packages/frontend/src/rides/RideRequestCreatePage.tsx",
  "utf8",
);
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
const rideMinePage = await readFile("packages/frontend/src/rides/RideMinePage.tsx", "utf8");
const ridesCss = await readFile("packages/frontend/src/rides/rides.css", "utf8");
const rideMobileCss = await readFile("packages/frontend/src/rides/rides-mobile.css", "utf8");
const webRouter = await readFile("apps/web/src/app/router/HoomaRouter.tsx", "utf8");

test("Ride create forms build explicit context compensation and audience contract input", () => {
  assert.match(offerCreatePage, /context:\s*rideContext/);
  assert.match(offerCreatePage, /compensationTerms:\s*buildRideOfferCompensationTerms/);
  assert.match(requestCreatePage, /context:\s*rideContext/);
  assert.match(requestCreatePage, /compensationTerms:\s*buildRideRequestCompensationTerms/);
  assert.match(requestCreatePage, /buildRideRequestAudience\(/);
  assert.match(requestCreatePage, /scope:\s*"GLOBAL"/);
  assert.match(requestCreatePage, /selection:\s*"ONE"/);
  assert.match(requestCreatePage, /selection:\s*"ALL_CURRENT"/);
  assert.doesNotMatch(requestCreatePage, /communityIds/);
  assert.doesNotMatch(offerCreatePage, /compensationTerms:\s*\{\s*type:\s*"FREE"\s*\}/);
  assert.doesNotMatch(requestCreatePage, /compensationTerms:\s*\{\s*type:\s*"FREE"\s*\}/);
});

test("Ride request Share With UI exposes exactly three audience choices and one visible question", () => {
  assert.match(requestCreatePage, />SHARE WITH</);
  assert.equal((requestCreatePage.match(/Who should see this Ride request\?/g) ?? []).length, 1);
  assert.match(requestCreatePage, />Everyone</);
  assert.match(requestCreatePage, /Visible in normal Ride request discovery\./);
  assert.match(requestCreatePage, />One of my HOOMAs</);
  assert.match(requestCreatePage, /Only members of the HOOMA you choose can see it\./);
  assert.match(requestCreatePage, />All my HOOMAs</);
  assert.match(requestCreatePage, /Share with every HOOMA where you are currently a member\./);
  assert.match(
    requestCreatePage,
    /Join or create a HOOMA to share this Ride request with a community\./,
  );
});

test("Ride audience selector is phone-first in authoritative Ride CSS and expands only on wider screens", () => {
  assert.match(ridesCss, /\.ride-audience-choice\s*\{[^}]*grid-template-columns:\s*1fr/s);
  assert.match(ridesCss, /@media \(min-width: 721px\)/);
  assert.match(ridesCss, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(ridesCss, /overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(
    rideMobileCss,
    /grid-template-columns:\s*repeat\(3|grid-template-columns:\s*1fr/,
  );
  assert.doesNotMatch(`${ridesCss}\n${rideMobileCss}`, /!important/);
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
  assert.match(requestCreatePage, /api\.updateRequest\(requestId/);
  assert.match(webRouter, /\/rides\/offers\/:offerId\/edit/);
  assert.match(webRouter, /\/rides\/requests\/:requestId\/edit/);
});

test("Ride request edit preserves saved Community audience unless the owner changes it", () => {
  assert.match(requestCreatePage, /audienceDirty/);
  assert.match(requestCreatePage, /editing && !audienceDirty/);
  assert.match(requestCreatePage, /\.\.\.\(audienceDirty/);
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
  // The banner no longer offers Request a Ride: the eight-card grid is the journey-selection entry.
  assert.doesNotMatch(gatewayPage, /ride-banner-action--wide/);
  // Offer Seats moved from the banner actions into the shortcut grid; it keeps the same
  // context-scoped navigation and the gateway passes its context into the grid.
  assert.match(featureGrid, /href: `\/rides\/offers\/new\$\{scopedQuery\}`/);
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
  assert.match(
    offersPage,
    /listOffers\(\{ limit: 30, \.\.\.\(rideContext \? \{ context: rideContext \} : \{\}\) \}\)/,
  );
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

test("On My Way and Offer Ride Services are GENERAL offer presets over the ordinary Offer workflow", () => {
  assert.ok(
    featureGrid.includes('href: "/rides/offers/new?context=GENERAL&shortcut=on-my-way"'),
    "On My Way must link to the existing offer create page with GENERAL context",
  );
  assert.ok(
    featureGrid.includes('href: "/rides/offers/new?context=GENERAL&shortcut=ride-services"'),
    "Offer Ride Services must link to the existing offer create page with GENERAL context",
  );
  // Each shortcut states its purpose once, in the page header; no in-form guidance paragraph.
  assert.ok(offerCreatePage.includes("SHORTCUT_SUBTITLE"));
  assert.ok(offerCreatePage.includes('["on-my-way",'));
  assert.ok(offerCreatePage.includes('"ride-services",'));
  assert.doesNotMatch(offerCreatePage, /shortcutGuide/);
  // Specialized journeys name their own journey: no generic TRIP heading over On My Way or Ride Services.
  assert.ok(
    offerCreatePage.includes('{specializedJourney ? null : <p className="eyebrow">TRIP</p>}'),
  );
  assert.ok(offerCreatePage.includes("createAnotherHref"));
  assert.ok(offerCreatePage.includes('<RideCompensationFields mode="offer"'));
  assert.equal(featureGrid.includes("/rides/offers/new?context=MATCHDAY&shortcut"), false);
});

test("Split Gas is a GENERAL fuel-contribution shortcut into the existing offer and request forms", () => {
  assert.ok(
    featureGrid.includes('href: "/rides/offers/new?context=GENERAL&shortcut=split-gas"'),
    "Split Gas must link to the existing offer create page with GENERAL context",
  );
  // Compact role choice on both existing forms; no new page or route.
  for (const source of [offerCreatePage, requestCreatePage]) {
    assert.ok(source.includes('label="Split Gas role"'));
    assert.ok(source.includes("<RideChoiceSwitch"));
    assert.ok(source.includes('href: "/rides/offers/new?context=GENERAL&shortcut=split-gas"'));
    assert.ok(source.includes('href: "/rides/request?context=GENERAL&shortcut=split-gas"'));
    assert.ok(source.includes('shortcut === "split-gas" && !editing'));
    assert.match(source, /"split-gas",\s*"/);
  }
  // New Split Gas offers: CASH, TOTAL basis, empty amount. Requests: CASH, no basis.
  assert.ok(
    offerCreatePage.includes("const SPLIT_GAS_OFFER_COMPENSATION: RideCompensationFormState"),
  );
  assert.ok(offerCreatePage.includes('type: "CASH",\n  basis: "TOTAL"'));
  assert.ok(
    requestCreatePage.includes("const SPLIT_GAS_REQUEST_COMPENSATION: RideCompensationFormState"),
  );
  assert.ok(requestCreatePage.includes('type: "CASH",\n};'));
  assert.equal(requestCreatePage.includes("basis:"), false, "requests carry no compensation basis");
  // Existing compensation controls and submission stay in place.
  assert.ok(offerCreatePage.includes('<RideCompensationFields mode="offer"'));
  assert.ok(requestCreatePage.includes("<RideCompensationFields"));
  assert.ok(requestCreatePage.includes("buildRideRequestCompensationTerms(compensation)"));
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
