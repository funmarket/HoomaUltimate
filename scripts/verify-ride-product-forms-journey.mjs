import assert from "node:assert/strict";

export const memberRide = "/api/v1/rides/v2";
export const publicRide = "/api/public/v1/rides/v2";
export const customDestination = "Destination address or place";
export const reviewHeading = (page) => page.getByRole("heading", { name: "Review Ride" });
export const reviewButton = (page) =>
  page.getByRole("button", { name: "Review Ride", exact: true });
export const actorLabel = (actor) => (actor === "OFFER" ? "Offer seats" : "Request a lift");
export const privateLabel = (actor) =>
  actor === "OFFER" ? "Choose exact driver origin" : "Choose private pickup point";
export const areaLabel = (actor) => (actor === "OFFER" ? "Origin area" : "Pickup area");
export const field = (page, name) =>
  page
    .locator(".ride-product-form label")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator("input, select, textarea");
export function detailPath(journey, id) {
  return "/rides/" + journey.resource + "/" + id + "?version=v2";
}
export function ownerPath(journey, id) {
  return memberRide + "/" + journey.resource + "/" + id + "/manage";
}
export async function expectResponse(response, wanted) {
  const body = await response.text();
  assert.equal(response.status(), wanted, body);
  return JSON.parse(body);
}
export function captureWrite(page, method, path) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === method && new URL(response.url()).pathname === path,
  );
}
export async function openCreateForm(page, base, journey) {
  await page.goto(base + "/rides", { waitUntil: "domcontentloaded" });
  await page.locator("[data-ride-product='" + journey.product + "']").click();
  if (journey.product === "MATCHDAY_RIDE" || journey.product === "HOOMA_RIDE") {
    await page.getByRole("link", { name: actorLabel(journey.actor), exact: true }).click();
  }
  await page.waitForURL("**/rides/product/" + journey.product + "?actor=" + journey.actor);
  await page.getByRole("heading", { name: "Create " + journey.label, exact: true }).waitFor();
}
export function locationPicker(page) {
  return page.locator(".osm-location-picker");
}
export async function confirmGps(page, label) {
  const picker = locationPicker(page);
  const gps = picker.getByRole("button", { name: "Use current location", exact: true });
  await gps.click();
  await picker.getByLabel("Location description", { exact: true }).fill(label);
  await picker.getByRole("button", { name: "Confirm location", exact: true }).click();
  await picker.waitFor({ state: "detached" });
}
export async function choosePlace(page, place) {
  const search = page.getByRole("searchbox", { name: "Search destinations", exact: true });
  await search.fill(place.name);
  await page.getByRole("button", { name: "Search destinations", exact: true }).click();
  await page.getByRole("button", { name: "Choose " + place.name, exact: true }).click();
}
export async function populateRide(page, fixture, journey, options = {}) {
  const offer = journey.actor === "OFFER";
  await field(page, areaLabel(journey.actor)).fill(journey.area);
  await field(page, offer ? "Departure time" : "Desired departure").fill(fixture.start);
  await field(page, offer ? "Total seats" : "Passengers").fill("2");
  await field(page, "Note").fill(journey.note);
  if (options.privatePoint !== false) {
    await page.getByRole("button", { name: privateLabel(journey.actor), exact: true }).click();
    await confirmGps(page, journey.exact);
  }
  if (journey.place) {
    assert.equal(await page.getByRole("textbox", { name: customDestination }).count(), 0);
    await choosePlace(page, journey.place);
    if (journey.event) {
      await page.getByRole("combobox", { name: /published match/i }).selectOption(journey.event.id);
    }
  } else {
    await field(page, customDestination).fill(journey.custom);
  }
  if (!offer) {
    await field(page, "Request expires").fill(fixture.expires);
    if (journey.privateAudience) {
      await page.getByRole("radio", { name: "One of my HOOMAs", exact: true }).check();
      await field(page, "Choose one HOOMA").selectOption(fixture.community.id);
    }
  } else {
    for (const [label, value] of [
      ["Vehicle make", "R08 Make"],
      ["Vehicle color", "Blue"],
      ["Vehicle model", "R08 Model"],
    ]) {
      await field(page, label).fill(value);
    }
    await page.getByRole("button", { name: "Add waypoint", exact: true }).click();
    await field(page, "Waypoint 1 area").fill("R08 Waypoint");
  }
  if (journey.product === "SPLIT_GAS") {
    await field(page, "Contribution per seat").fill("2.375");
    await field(page, "Currency").selectOption("TND");
  } else if (journey.cash) {
    await page
      .getByRole("button", { name: offer ? "Charge cash" : "Offer cash", exact: true })
      .click();
    await field(page, "Amount").fill("2.375");
    await field(page, "Currency").selectOption("TND");
    if (offer) await field(page, "Charge").selectOption("TOTAL");
  }
}
export async function verifyReservedRoutes(page, base) {
  await page.goto(base + "/rides", { waitUntil: "domcontentloaded" });
  for (const product of ["PICK_ME_UP", "RIDE_SERVICE"]) {
    const tile = page.locator("[data-ride-product='" + product + "']");
    await tile.waitFor();
    assert(await tile.isDisabled(), product);
    await page.goto(base + "/rides/product/" + product + "?actor=REQUEST", {
      waitUntil: "domcontentloaded",
    });
    await page.getByText("Not available yet.", { exact: true }).waitFor();
    assert.equal(await page.locator("main form").count(), 0, product);
    await page.goto(base + "/rides", { waitUntil: "domcontentloaded" });
  }
  for (const path of [
    "/rides/product/UNKNOWN?actor=OFFER",
    "/rides/product/SPLIT_GAS?actor=REQUEST",
  ]) {
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Ride option unavailable", exact: true }).waitFor();
    assert.equal(await page.locator("main form").count(), 0, path);
  }
  const protectedPath = "/rides/product/ON_MY_WAY?actor=OFFER";
  await page.goto(base + protectedPath, { waitUntil: "domcontentloaded" });
  await page.waitForURL(
    (url) => url.pathname === "/register" && url.searchParams.get("returnTo") === protectedPath,
  );
  assert.equal(await reviewButton(page).count(), 0, "Guests cannot write");
}
export async function assertJourneyReadback(env, page, contexts, journey, { id, trip }) {
  const { owner, member, guest } = contexts;
  const { base, db, fixture } = env;
  assert.equal(trip.actor, journey.actor);
  assert.equal(trip.productId, journey.product);
  const offer = journey.actor === "OFFER";
  const row = offer
    ? await db.rideOffer.findUniqueOrThrow({ where: { id } })
    : await db.rideRequest.findUniqueOrThrow({ where: { id } });
  assert.equal(row.productId, journey.product);
  assert.equal(row.context, null);
  assert.equal(row.destinationPlaceId, journey.place?.id ?? null);
  assert.equal(row.matchEventId, journey.event?.id ?? null);
  assert.equal(row.note, journey.note);
  assert.equal(row.customDestinationLabel, journey.place ? null : journey.custom);
  if (journey.product === "ON_MY_WAY") {
    assert.equal(Number(row.customDestinationLatitude), 36.81063);
    assert.equal(Number(row.customDestinationLongitude), 10.18153);
  }
  const privatePath = ownerPath(journey, id);
  const ownerResult = await expectResponse(await owner.request.get(base + privatePath), 200);
  const savedPrivate = offer ? ownerResult.originLocation : ownerResult.pickupLocation;
  assert.equal(savedPrivate.label, journey.exact);
  assert.equal(savedPrivate.latitude, 36.81063);
  assert.equal(savedPrivate.longitude, 10.18153);
  assert.equal(
    ownerResult.compensationTerms.type,
    journey.product === "SPLIT_GAS" ? "SPLIT_GAS" : journey.cash ? "CASH" : "FREE",
  );
  if (journey.cash || journey.product === "SPLIT_GAS") {
    assert.equal(ownerResult.compensationTerms.amountMinor, 2375);
    assert.equal(ownerResult.compensationTerms.currency, "TND");
    if (offer)
      assert.equal(
        ownerResult.compensationTerms.basis,
        journey.product === "SPLIT_GAS" ? "PER_SEAT" : "TOTAL",
      );
  }
  if (offer) {
    assert.equal(ownerResult.totalSeats, 2);
    assert.equal(ownerResult.vehicleMake, "R08 Make");
    assert(ownerResult.waypoints.some((waypoint) => waypoint.areaLabel === "R08 Waypoint"));
  } else {
    assert.equal(ownerResult.passengerCount, 2);
    assert.equal(ownerResult.audience.scope, journey.privateAudience ? "COMMUNITY" : "GLOBAL");
  }
  const publicDetail = base + publicRide + "/" + journey.resource + "/" + id;
  const viewable = journey.privateAudience
    ? await expectResponse(
        await member.request.get(
          base + memberRide + "/communities/" + fixture.community.id + "/requests/" + id,
        ),
        200,
      )
    : await expectResponse(await guest.request.get(publicDetail), 200);
  assert.equal(viewable.productId, journey.product);
  assert(!("context" in viewable) && !("matchEventId" in viewable));
  assert(!("originLocation" in viewable) && !("pickupLocation" in viewable));
  assert(!JSON.stringify(viewable).includes(journey.exact));
  if (journey.privateAudience) {
    assert.equal((await guest.request.get(publicDetail)).status(), 404);
    const outsider = contexts.outsider;
    assert.equal(
      (
        await outsider.request.get(
          base + memberRide + "/communities/" + fixture.community.id + "/requests/" + id,
        )
      ).status(),
      404,
    );
  }
  const mine = await expectResponse(
    await owner.request.get(base + memberRide + "/mine/" + journey.resource),
    200,
  );
  assert(mine.items.some((item) => item.id === id));
  await page.goto(base + "/rides/mine", { waitUntil: "domcontentloaded" });
  const products = page.getByRole("button", { name: "Show Ride products", exact: true });
  if (await products.isVisible()) await products.click();
  const link = page
    .locator("a[href='" + detailPath(journey, id) + "']")
    .filter({ hasText: offer ? "Manage offer" : "Manage request" });
  await link.waitFor();
  await link.click();
  await page.waitForURL("**" + detailPath(journey, id));
  return { ownerResult, owner };
}
export async function editRide(env, page, outsider, journey, { id }, state) {
  const { base, db } = env;
  const { ownerResult, owner } = state;
  const offer = journey.actor === "OFFER";
  const detail = detailPath(journey, id);
  const editPath = detail.replace("?version=v2", "/edit?version=v2");
  const forbidden = await outsider.newPage();
  await forbidden.goto(base + editPath, { waitUntil: "domcontentloaded" });
  await forbidden.getByRole("heading", { name: "Ride editing unavailable" }).waitFor();
  assert.equal(await reviewButton(forbidden).count(), 0);
  await forbidden.close();
  await page
    .getByRole("link", { name: offer ? "Edit Ride offer" : "Edit Ride request", exact: true })
    .click();
  await page.waitForURL("**" + editPath);
  await page.getByRole("heading", { name: "Edit " + journey.label, exact: true }).waitFor();
  assert.equal(await field(page, "Note").inputValue(), journey.note);
  await field(page, "Note").fill(journey.update);
  await reviewButton(page).click();
  await reviewHeading(page).waitFor();
  const signal = captureWrite(page, "PATCH", memberRide + "/" + journey.resource + "/" + id);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  const response = await signal;
  assert.deepEqual(
    response.request().postDataJSON(),
    { note: journey.update },
    "Only changed fields are patched",
  );
  const updated = await expectResponse(response, 200);
  assert.equal(updated.trip.productId, journey.product);
  await page.waitForURL("**" + detail);
  const result = await expectResponse(await owner.request.get(base + ownerPath(journey, id)), 200);
  assert.deepEqual(result.compensationTerms, ownerResult.compensationTerms);
  assert.deepEqual(
    offer ? result.originLocation : result.pickupLocation,
    offer ? ownerResult.originLocation : ownerResult.pickupLocation,
  );
  if (!offer) assert.deepEqual(result.audience, ownerResult.audience);
  const row = offer
    ? await db.rideOffer.findUniqueOrThrow({ where: { id } })
    : await db.rideRequest.findUniqueOrThrow({ where: { id } });
  assert.equal(row.note, journey.update);
  assert.equal(row.productId, journey.product);
}
