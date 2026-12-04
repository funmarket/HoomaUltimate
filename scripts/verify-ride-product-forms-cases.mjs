import assert from "node:assert/strict";
import { join } from "node:path";
import sharp from "sharp";
import {
  areaLabel,
  captureWrite,
  choosePlace,
  confirmGps,
  customDestination,
  detailPath,
  expectResponse,
  field,
  locationPicker,
  memberRide,
  openCreateForm,
  ownerPath,
  populateRide,
  reviewButton,
  reviewHeading,
} from "./verify-ride-product-forms-journey.mjs";

async function captureScreenshot(page, options) {
  try {
    await page.screenshot(options);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("Unable to capture screenshot")) {
      throw error;
    }
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    await page.screenshot(options);
  }
}

export async function publishRide(env, page, journey) {
  const { out } = env;
  await reviewButton(page).click();
  await reviewHeading(page).waitFor();
  await page.getByText(journey.area, { exact: true }).waitFor();
  await page.getByText(journey.exact, { exact: true }).waitFor();
  await page.getByText(journey.place?.name ?? journey.custom, { exact: true }).waitFor();
  if (journey.product === "MATCHDAY_RIDE" && journey.actor === "OFFER") {
    await page.goBack();
    await reviewButton(page).waitFor();
    assert.equal(await field(page, "Origin area").inputValue(), journey.area);
    assert.equal(
      await page.getByRole("combobox", { name: /published match/i }).inputValue(),
      journey.event.id,
    );
    await reviewButton(page).click();
    await reviewHeading(page).waitFor();
    env.status("Browser Back preserves an unsaved reviewed form");
  }
  await captureScreenshot(page, {
    path: join(out, "product-" + journey.key + "-review.png"),
    animations: "disabled",
  });
  const path = memberRide + "/" + journey.resource;
  const isWrite = (url) => url.pathname === path;
  const publish = page.getByRole("button", { name: "Publish Ride", exact: true });
  if (journey.product === "SPLIT_GAS") {
    const fail = (route) =>
      route.request().method() === "POST"
        ? route.fulfill({
            status: 503,
            json: { error: { code: "R08_TEST_FAILURE", message: "R08 controlled write failure" } },
          })
        : route.continue();
    await page.route(isWrite, fail);
    const failed = captureWrite(page, "POST", path);
    await publish.click();
    await expectResponse(await failed, 503);
    await page.getByRole("alert").filter({ hasText: "R08 controlled write failure" }).waitFor();
    await page.unroute(isWrite, fail);
    await reviewHeading(page).waitFor();
    await page.getByText(journey.note, { exact: true }).waitFor();
    env.status("Failed creation keeps reviewed state for retry");
  }
  const submitted = [];
  const track = (request) => {
    if (request.method() === "POST" && isWrite(new URL(request.url())))
      submitted.push(request.url());
  };
  page.on("request", track);
  try {
    const written = captureWrite(page, "POST", path);
    await publish.evaluate((button) => {
      button.click();
      button.click();
    });
    const readback = await expectResponse(await written, 201);
    await page.waitForURL("**" + detailPath(journey, readback.id));
    assert.equal(submitted.length, 1, "Repeated clicks must not issue duplicate V2 mutations");
    return readback;
  } finally {
    page.off("request", track);
  }
}
export async function checkProviderOutage(page, journey) {
  assert.equal(
    process.env.R08_PROVIDER_FAILURE,
    "true",
    "Set up an unavailable provider in the local fixture",
  );
  for (const method of ["Select map center", "Use current location"]) {
    await page.getByRole("button", { name: "Choose on map", exact: true }).click();
    const picker = locationPicker(page);
    await picker.getByLabel("Address or place", { exact: true }).fill("R08 Provider Failure");
    const providerFailure = captureWrite(page, "POST", "/api/v1/rides/locations/search");
    await picker.getByRole("button", { name: "Search", exact: true }).click();
    await expectResponse(await providerFailure, 503);
    await picker
      .getByText("Ride location search is temporarily unavailable", { exact: true })
      .waitFor();
    if (method === "Use current location") {
      await confirmGps(page, journey.custom);
    } else {
      await picker.getByRole("button", { name: method, exact: true }).click();
      await picker.getByLabel("Location description", { exact: true }).fill(journey.custom);
      await picker.getByRole("button", { name: "Confirm location", exact: true }).click();
      await picker.waitFor({ state: "detached" });
    }
    await page.getByText("Map location confirmed.", { exact: true }).waitFor();
  }
}
export async function checkInvalidCommands(env, owner, journey) {
  const { fixture, base } = env;
  const api = base + memberRide + "/offers";
  const command = {
    productId: journey.product,
    destination: { type: "PLACE", placeId: fixture.pitch.id },
    originAreaLabel: journey.area,
    departureAt: fixture.start + ":00.000Z",
    totalSeats: 2,
    compensationTerms: { type: "FREE" },
  };
  for (const [patch, status] of [
    [{ matchEventId: fixture.otherMatch.id }, 409],
    [{ destination: { type: "PLACE", placeId: fixture.archived.id } }, 404],
    [{ destination: { type: "PLACE", placeId: fixture.regular.id } }, 409],
    [{ compensationTerms: { type: "CASH", amountMinor: 0, currency: "TND", basis: "TOTAL" } }, 400],
    [
      { compensationTerms: { type: "CASH", amountMinor: 1000, currency: "FAKE", basis: "TOTAL" } },
      400,
    ],
    [
      { compensationTerms: { type: "CASH", amountMinor: 1000, currency: "TND", basis: "FAKE" } },
      400,
    ],
  ]) {
    await expectResponse(
      await owner.request.post(api, { headers: { origin: base }, data: { ...command, ...patch } }),
      status,
    );
  }
  env.status("Real API rejects mismatched match, archived/ineligible venues and invalid terms");
}
export async function checkArchiveRejection(env, page, example) {
  const { base, db, fixture } = env;
  const journey = {
    ...example,
    product: "HOOMA_RIDE",
    label: "HOOMA Ride",
    event: null,
    place: fixture.stale,
  };
  await openCreateForm(page, base, journey);
  // A canonical-only form must not accept a missing destination.
  await reviewButton(page).click();
  await page.getByRole("alert").waitFor();
  assert.equal(await reviewHeading(page).count(), 0);
  await populateRide(page, fixture, journey, { privatePoint: false });
  await reviewButton(page).click();
  await reviewHeading(page).waitFor();
  const count = await db.rideOffer.count();
  await db.place.update({ where: { id: fixture.stale.id }, data: { archivedAt: new Date() } });
  try {
    const rejected = captureWrite(page, "POST", memberRide + "/offers");
    await page.getByRole("button", { name: "Publish Ride", exact: true }).click();
    await expectResponse(await rejected, 404);
    await page.getByRole("alert").waitFor();
    assert.equal(await db.rideOffer.count(), count);
    await page.getByRole("button", { name: "Back to editing", exact: true }).click();
    await page
      .getByRole("status")
      .filter({ hasText: "Selected destination: " + fixture.stale.name })
      .waitFor();
    await page.getByRole("button", { name: "Clear destination", exact: true }).click();
    await choosePlace(page, fixture.regular);
    await reviewButton(page).click();
    await reviewHeading(page).waitFor();
    await page.getByText(fixture.regular.name, { exact: true }).waitFor();
    await page.getByText(journey.area, { exact: true }).waitFor();
  } finally {
    await db.place.update({ where: { id: fixture.stale.id }, data: { archivedAt: null } });
  }
  env.status("Missing destination and stale catalogue rejection preserve draft");
}
export async function checkPhotoRecovery(env, page, journey, owner) {
  const { base, db } = env;
  const detail = detailPath(journey, journey.id);
  await page.goto(base + detail.replace("?version=v2", "/edit?version=v2"));
  await field(page, "Note").fill(journey.update + " with photo");
  const photo = await sharp({
    create: { width: 8, height: 8, channels: 4, background: "#4a9288" },
  })
    .png()
    .toBuffer();
  await field(page, "Optional vehicle photo").setInputFiles({
    name: "r08-fixture.png",
    mimeType: "image/png",
    buffer: photo,
  });
  await reviewButton(page).click();
  await reviewHeading(page).waitFor();
  const photoPath = "/api/v1/rides/offers/" + journey.id + "/photo";
  const photoMatcher = (url) => url.pathname === photoPath;
  const fail = (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 503,
          json: { error: { code: "R08_MEDIA_TEST", message: "R08 controlled media failure" } },
        })
      : route.continue();
  await page.route(photoMatcher, fail);
  const writes = [];
  const track = (req) => {
    if (
      req.method() === "PATCH" &&
      new URL(req.url()).pathname === memberRide + "/offers/" + journey.id
    )
      writes.push(req.url());
  };
  page.on("request", track);
  try {
    const first = captureWrite(page, "PUT", photoPath);
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expectResponse(await first, 503);
    await page.getByRole("heading", { name: "Ride saved", exact: true }).waitFor();
    const row = await db.rideOffer.findUniqueOrThrow({ where: { id: journey.id } });
    assert.equal(row.note, journey.update + " with photo");
    const manage = await expectResponse(
      await owner.request.get(base + ownerPath(journey, journey.id)),
      200,
    );
    assert.equal(manage.hasVehiclePhoto, false, "A failed upload is not reported as saved");
    await page.unroute(photoMatcher, fail);
    const retried = captureWrite(page, "PUT", photoPath);
    await page.getByRole("button", { name: "Retry vehicle photo", exact: true }).click();
    await expectResponse(await retried, 200);
    await page.waitForURL("**" + detail);
    await page.getByRole("button", { name: "Remove photo", exact: true }).waitFor();
    const media = await owner.request.get(
      base + "/api/public/v1/rides/offers/" + journey.id + "/photo",
    );
    assert.equal(media.status(), 200);
    assert.match(media.headers()["content-type"], /^image\/png/);
    assert.deepEqual(await media.body(), photo, "Provider readback returns the uploaded bytes");
    assert.equal(writes.length, 1, "Retrying a photo must not cause another Ride edit");
    const removal = captureWrite(page, "DELETE", photoPath);
    await page.getByRole("button", { name: "Remove photo", exact: true }).click();
    assert.equal((await removal).status(), 204);
    const noPhoto = await expectResponse(
      await owner.request.get(base + ownerPath(journey, journey.id)),
      200,
    );
    assert.equal(noPhoto.hasVehiclePhoto, false);
  } finally {
    page.off("request", track);
  }
  env.status("Failed media, photo-only retry, readback and removal");
}
const appearances = ["system", "light", "evolve-green", "pillars-dark", "carbon-dark"];
async function screenshot(env, page, phase, mode, width) {
  const info = await page.locator(".ride-product-form").evaluate((form) => ({
    appearance: document.documentElement.dataset.appearance,
    unneededX: Math.max(
      form.scrollWidth - form.clientWidth,
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
    controls: [
      ...form.querySelectorAll(
        "button, a.hooma-outline-control, input:not([type='radio']), select, textarea",
      ),
    ]
      .filter((node) => node.getClientRects().length > 0)
      .map((node) => ({
        label:
          node.textContent?.trim() ||
          node.closest("label")?.textContent?.trim() ||
          node.getAttribute("aria-label"),
        height: node.getBoundingClientRect().height,
        left: node.getBoundingClientRect().left,
        right: node.getBoundingClientRect().right,
      })),
  }));
  assert.equal(info.appearance, mode);
  assert(info.unneededX <= 1, phase + " wide overflow " + JSON.stringify(info));
  for (const target of info.controls) {
    assert(
      target.height >= 48 && target.left >= 0 && target.right <= width + 1,
      JSON.stringify({ phase, mode, width, target }),
    );
  }
  await captureScreenshot(page, {
    path: join(env.out, [phase, mode, width].join("-") + ".png"),
    fullPage: true,
    animations: "disabled",
  });
}
export async function checkResponsiveForms(env, journey) {
  const { fixture, base } = env;
  for (const mode of appearances) {
    const context = await env.createContext("r08owner");
    await context.addInitScript(
      ({ origin, key, value }) => {
        if (window === window.top && location.origin === origin) localStorage.setItem(key, value);
      },
      { origin: base, key: env.appearanceKey, value: mode },
    );
    const page = await context.newPage();
    await openCreateForm(page, base, journey);
    await populateRide(page, fixture, journey, { privatePoint: false });
    for (const width of [320, 360, 375, 390, 393, 412, 430, 768, 1440]) {
      await page.setViewportSize({ width, height: 760 });
      await screenshot(env, page, "create", mode, width);
    }
    await page.setViewportSize({ width: 390, height: 760 });
    await reviewButton(page).click();
    await reviewHeading(page).waitFor();
    await screenshot(env, page, "review", mode, 390);
    await page.getByRole("button", { name: "Back to editing", exact: true }).click();
    await reviewButton(page).waitFor();
    assert.equal(await field(page, customDestination).inputValue(), journey.custom);
    if (mode === "system") {
      await page.getByText("Appearance", { exact: true }).first().click();
      await page.getByRole("radio", { name: /^Light/ }).check();
      await page.waitForFunction(() => document.documentElement.dataset.appearance === "light");
      assert.equal(await field(page, areaLabel(journey.actor)).inputValue(), journey.area);
      assert.equal(await field(page, customDestination).inputValue(), journey.custom);
      await page.getByRole("radio", { name: /^System theme/ }).check();
    }
    await page.goto(
      base + detailPath(journey, journey.id).replace("?version=v2", "/edit?version=v2"),
    );
    await reviewButton(page).waitFor();
    await screenshot(env, page, "edit", mode, 390);
    await context.close();
    env.status("Responsive browser forms " + mode);
  }
}
export async function checkTelegramForm(env, journey) {
  const context = await env.createContext("r08owner", { viewport: { width: 393, height: 750 } });
  await context.addInitScript((origin) => {
    if (window.top !== window || location.origin !== origin) return;
    let back;
    window.Telegram = {
      WebApp: {
        initData: "",
        colorScheme: "dark",
        ready() {},
        expand() {},
        viewportHeight: 740,
        viewportStableHeight: 740,
        safeAreaInset: { top: 20, bottom: 12, left: 0, right: 0 },
        contentSafeAreaInset: { top: 8, bottom: 8, left: 0, right: 0 },
        BackButton: {
          show() {
            document.documentElement.dataset.fixtureBack = "shown";
          },
          hide() {
            delete document.documentElement.dataset.fixtureBack;
          },
          onClick(callback) {
            back = callback;
          },
          offClick(callback) {
            if (back === callback) back = undefined;
          },
        },
      },
    };
    window.r08FixtureBack = () => back?.();
  }, env.base);
  const page = await context.newPage();
  await openCreateForm(page, env.base, journey);
  await populateRide(page, env.fixture, journey, { privatePoint: false });
  await reviewButton(page).click();
  await reviewHeading(page).waitFor();
  assert.equal(await page.locator("html").getAttribute("data-telegram-runtime"), "active");
  await page.waitForFunction(() => document.documentElement.dataset.fixtureBack === "shown");
  await page.evaluate(() => window.r08FixtureBack());
  await reviewButton(page).waitFor();
  assert.equal(await field(page, "Note").inputValue(), journey.note);
  await captureScreenshot(page, {
    path: join(env.out, "telegram-form-back-393.png"),
    animations: "disabled",
  });
  await context.close();
  env.status("Simulated Telegram browser bridge Back preserves a reviewed draft");
}

export async function checkChangedCustomDestination(env, page, journey) {
  const { base, db } = env;
  const detail = detailPath(journey, journey.id);
  await page.goto(base + detail.replace("?version=v2", "/edit?version=v2"), {
    waitUntil: "domcontentloaded",
  });
  const editedLabel = journey.custom + " updated";
  await field(page, customDestination).fill(editedLabel);
  await reviewButton(page).click();
  await reviewHeading(page).waitFor();
  await page.getByText(editedLabel, { exact: true }).waitFor();
  assert.equal(await page.getByText(journey.custom, { exact: true }).count(), 0);
  const signal = captureWrite(page, "PATCH", memberRide + "/offers/" + journey.id);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  const response = await signal;
  assert.deepEqual(response.request().postDataJSON(), {
    destination: { type: "CUSTOM", customDestinationLabel: editedLabel },
  });
  await expectResponse(response, 200);
  await page.waitForURL("**" + detail);
  const row = await db.rideOffer.findUniqueOrThrow({ where: { id: journey.id } });
  assert.equal(row.customDestinationLabel, editedLabel);
  assert.equal(row.customDestinationLatitude, null);
  assert.equal(row.customDestinationLongitude, null);
  assert.equal(row.note, journey.update);
  env.status("Custom-destination edit reviews and persists only the new label");
}

export async function checkClosedRideEditing(env, page, journey, owner) {
  const { base, db } = env;
  const offer = journey.actor === "OFFER";
  const resource = offer ? "offers" : "requests";
  await page.goto(base + detailPath(journey, journey.id), { waitUntil: "domcontentloaded" });
  const cancelling = captureWrite(
    page,
    "POST",
    memberRide + "/" + resource + "/" + journey.id + "/cancel",
  );
  await page
    .getByRole("button", { name: offer ? "Cancel Ride offer" : "Cancel request", exact: true })
    .click();
  await expectResponse(await cancelling, 200);
  await page.goto(
    base + detailPath(journey, journey.id).replace("?version=v2", "/edit?version=v2"),
    {
      waitUntil: "domcontentloaded",
    },
  );
  await page.getByRole("heading", { name: "Ride details are read-only", exact: true }).waitFor();
  assert.equal(await reviewButton(page).count(), 0);
  await expectResponse(
    await owner.request.patch(base + memberRide + "/" + resource + "/" + journey.id, {
      headers: { origin: base },
      data: { note: "R08 test: closed records must reject a write" },
    }),
    409,
  );
  const row = offer
    ? await db.rideOffer.findUniqueOrThrow({ where: { id: journey.id } })
    : await db.rideRequest.findUniqueOrThrow({ where: { id: journey.id } });
  assert.equal(row.status, "CANCELLED");
  assert.equal(row.productId, journey.product);
  env.status("Closed " + journey.actor + " cannot be edited after real owner cancellation");
}
