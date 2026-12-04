// The runner only accepts a loopback Web/API and a disposable, explicitly named PostgreSQL database.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getDatabaseClient } from "@hooma/database";
import {
  assertJourneyReadback,
  editRide,
  openCreateForm,
  populateRide,
  verifyReservedRoutes,
} from "./verify-ride-product-forms-journey.mjs";
import {
  checkArchiveRejection,
  checkChangedCustomDestination,
  checkClosedRideEditing,
  checkInvalidCommands,
  checkPhotoRecovery,
  checkProviderOutage,
  checkResponsiveForms,
  checkTelegramForm,
  publishRide,
} from "./verify-ride-product-forms-cases.mjs";

const preview = new URL(process.env.R08_PREVIEW_URL ?? "http://127.0.0.1:3829");
const database = new URL(process.env.DATABASE_URL ?? "");
assert.equal(preview.hostname, "127.0.0.1", "Use a local Web preview");
assert.equal(database.hostname, "127.0.0.1", "Use a local PostgreSQL server");
assert.equal(database.pathname, "/r08_fixture", "Use the disposable R08 fixture database");
assert.equal(process.env.NODE_ENV, "test");
assert(process.env.R08_FIXTURE_FILE && process.env.R08_FIXTURE_PASSWORD);
const fixture = JSON.parse(await readFile(process.env.R08_FIXTURE_FILE, "utf8"));
const out = process.env.R08_BROWSER_OUTPUT ?? "ride-product-forms-browser-evidence";
const base = preview.origin;
const appearanceKey = "hooma-web-appearance";
const db = getDatabaseClient();
const { chromium } = await import(process.env.R08_PLAYWRIGHT_MODULE ?? "playwright");
const browser = await chromium.launch({
  ...(process.env.R08_CHROMIUM_PATH ? { executablePath: process.env.R08_CHROMIUM_PATH } : {}),
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
const outcomes = [];
const contexts = [];
const pageErrors = [];
let verificationPage;
const reusable = {
  fixture,
  base,
  db,
  out,
  appearanceKey,
  async createContext(username, options = {}) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 760 },
      timezoneId: "UTC",
      geolocation: { latitude: 36.81063, longitude: 10.18153, accuracy: 8 },
      permissions: ["geolocation"],
      ...options,
    });
    contexts.push(context);
    context.on("page", (page) => {
      page.setDefaultTimeout(8000);
      page.setDefaultNavigationTimeout(8000);
      page.on("pageerror", (error) => pageErrors.push(error.message));
    });
    if (username) {
      const response = await context.request.post(base + "/api/public/v1/auth/login", {
        headers: { origin: base },
        data: { loginUsername: username, password: process.env.R08_FIXTURE_PASSWORD },
      });
      assert.equal(response.status(), 200, await response.text());
    }
    return context;
  },
  status: (name, details = {}) => {
    outcomes.push({ name, result: "pass", ...details });
    console.log(name + " PASS");
  },
};
await mkdir(out, { recursive: true });
const cases = [
  {
    product: "MATCHDAY_RIDE",
    actor: "OFFER",
    label: "Match Day Ride",
    place: fixture.pitch,
    event: fixture.match,
  },
  { product: "MATCHDAY_RIDE", actor: "REQUEST", label: "Match Day Ride", place: fixture.stadium },
  {
    product: "HOOMA_RIDE",
    actor: "OFFER",
    label: "HOOMA Ride",
    place: fixture.regular,
    cash: true,
  },
  {
    product: "HOOMA_RIDE",
    actor: "REQUEST",
    label: "HOOMA Ride",
    place: fixture.regular,
    privateAudience: true,
  },
  { product: "ON_MY_WAY", actor: "OFFER", label: "On My Way", cash: true },
  { product: "SPLIT_GAS", actor: "OFFER", label: "Split Gas" },
  { product: "REQUEST_RIDE", actor: "REQUEST", label: "Request a Ride", cash: true },
];
const journeys = cases.map((item, index) => ({
  ...item,
  key: item.product + "-" + item.actor,
  resource: item.actor === "OFFER" ? "offers" : "requests",
  area: "R08 Public Area " + (index + 1),
  note: "R08 Creation " + (index + 1),
  update: "R08 Edited " + (index + 1),
  custom: "R08 Destination " + (index + 1),
  exact: "R08 Private Location " + (index + 1),
}));
try {
  const owner = await reusable.createContext("r08owner");
  const outsider = await reusable.createContext("r08outsider");
  const member = await reusable.createContext("r08member");
  const guest = await reusable.createContext();
  const page = await owner.newPage();
  verificationPage = page;
  const unauthenticated = await guest.newPage();
  await verifyReservedRoutes(unauthenticated, base);
  reusable.status("Reserved, unknown, unsupported actor and anonymous form boundaries");
  assert.equal(await db.rideOffer.count(), 0);
  assert.equal(await db.rideRequest.count(), 0);
  const created = [];
  for (const journey of journeys) {
    console.log("Starting " + journey.key);
    await openCreateForm(page, base, journey);
    await populateRide(page, fixture, journey);
    console.log("Filled " + journey.key);
    if (journey.product === "ON_MY_WAY") {
      await checkProviderOutage(page, journey);
      reusable.status("Confirmed map and GPS during a real provider outage");
    }
    if (journey.product === "MATCHDAY_RIDE" && journey.actor === "OFFER") {
      await checkInvalidCommands(reusable, owner, journey);
    }
    const readback = await publishRide(reusable, page, journey);
    console.log("Published " + journey.key);
    created.push({ ...journey, id: readback.id });
    const state = await assertJourneyReadback(
      reusable,
      page,
      { owner, member, outsider, guest },
      journey,
      readback,
    );
    await editRide(reusable, page, outsider, journey, readback, state);
    reusable.status("Complete UI / API / PostgreSQL " + journey.key, { id: readback.id });
  }
  const first = created[0];
  await checkArchiveRejection(reusable, page, first);
  await checkPhotoRecovery(reusable, page, first, owner);
  await checkResponsiveForms(
    reusable,
    created.find((item) => item.product === "ON_MY_WAY"),
  );
  await checkTelegramForm(reusable, first);
  await checkChangedCustomDestination(
    reusable,
    page,
    created.find((item) => item.product === "ON_MY_WAY"),
  );
  await checkClosedRideEditing(reusable, page, first, owner);
  await checkClosedRideEditing(reusable, page, created[1], owner);
  assert.equal(await db.rideOffer.count(), 4, "No duplicate browser offers or unexpected fixtures");
  assert.equal(
    await db.rideRequest.count(),
    3,
    "No duplicate browser requests or unexpected fixtures",
  );
  assert.deepEqual(pageErrors, []);
  reusable.status("All seven rows persisted once; browser page errors");
} catch (error) {
  if (verificationPage) {
    await verificationPage
      .screenshot({ path: join(out, "failure.png"), fullPage: true })
      .catch(() => {});
    console.error("Fixture page:", new URL(verificationPage.url()).pathname);
    console.error(
      await verificationPage
        .locator("main")
        .innerText({ timeout: 1000 })
        .catch(() => ""),
    );
  }
  throw error;
} finally {
  await writeFile(
    join(out, "browser-results.json"),
    JSON.stringify({ outcomes, pageErrors }, null, 2),
  );
  await Promise.allSettled(contexts.map((context) => context.close()));
  await browser.close();
  await db.$disconnect();
}
