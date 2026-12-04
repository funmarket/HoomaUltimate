// Execute against the real application with the disposable R07 fixture rides.
// Expected fixture labels are enumerated in the checks; no API success is mocked.
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(process.env.R07_PLAYWRIGHT_MODULE ?? "playwright");
const address = new URL(process.env.R07_PREVIEW_URL ?? "http://127.0.0.1:3817");
assert.match(
  address.hostname,
  /^(localhost|127\.0\.0\.1|\[::1\])$/,
  "Run against a disposable local preview only.",
);
const base = address.origin;
const root = process.env.R07_BROWSER_OUTPUT ?? "ride-hub-browser-evidence";
assert(
  process.env.R07_TEST_USERNAME && process.env.R07_TEST_PASSWORD,
  "Provide an isolated fixture account.",
);
await mkdir(root, { recursive: true });
const browser = await chromium.launch({
  ...(process.env.R07_CHROMIUM_PATH ? { executablePath: process.env.R07_CHROMIUM_PATH } : {}),
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const contexts = [];
const pageErrors = [];
const appConsoleErrors = [];
const retiredArtworkRequests = [];
const historyArtworkFailures = [];
const retainedHistory = /^\/rides\/icons\/my-rides-(160|256)\.webp$/;
async function newRideContext(options) {
  const context = await browser.newContext(options);
  contexts.push(context);
  context.on("page", (page) => {
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      // The scenario deliberately exercises HTTP errors and aborted banner requests.
      // Static Ride artwork has its own network and decode assertions.
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource:"))
        appConsoleErrors.push(message.text());
    });
  });
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (
      url.origin === base &&
      (url.pathname === "/rides/on-my-way-banner.png" ||
        (url.pathname.startsWith("/rides/icons/") && !retainedHistory.test(url.pathname)))
    )
      retiredArtworkRequests.push(url.pathname);
  });
  context.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin === base && retainedHistory.test(url.pathname) && response.status() >= 400)
      historyArtworkFailures.push(`${response.status()} ${url.pathname}`);
  });
  return context;
}
const record = [];
const titles = [
  "Match Day Ride",
  "HOOMA Ride",
  "On My Way",
  "Split Gas",
  "Request a Ride",
  "Pick Me Up",
  "Offer Ride Services",
];
const appearances = ["system", "light", "evolve-green", "pillars-dark", "carbon-dark"];
function hue(value) {
  const a = value
    .match(/[\d.]+/g)
    ?.slice(0, 3)
    .map(Number);
  return a?.reduce(
    (r, v, i) =>
      r +
      [0.2126, 0.7152, 0.0722][i] *
        (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4),
    0,
  );
}
function contrast(a, b) {
  const x = hue(a),
    y = hue(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
async function rendered(page, width, appearance, file, expectedProduct = "Match Day Ride") {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(base + "/rides", { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Ride together." }).waitFor();
  const activity = page.locator(".ride-hub__activity-list");
  await activity.getByText("Legacy ride", { exact: true }).first().waitFor();
  await activity.getByText(expectedProduct, { exact: true }).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const metrics = await page.locator(".ride-hub").evaluate((el) => {
    const info = (x) => {
      const a = x.getBoundingClientRect(),
        s = getComputedStyle(x);
      return {
        name: x.textContent.trim(),
        width: a.width,
        height: a.height,
        left: a.left,
        right: a.right,
        top: a.top,
        bottom: a.bottom,
        radius: s.borderRadius,
        color: s.color,
        background: s.backgroundColor,
        overflow: x.scrollWidth - x.clientWidth,
      };
    };
    return {
      theme: document.documentElement.dataset.appearance,
      system: document.documentElement.dataset.theme,
      documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      product: [...el.querySelectorAll("[data-ride-product]")].map(info),
      label: [...el.querySelectorAll("[data-ride-product] .ride-hub__product-copy strong")].map(
        (x) => x.textContent,
      ),
      controls: [...el.querySelectorAll(".hooma-outline-control")].map(info),
      labels: [...el.querySelectorAll(".ride-hub__product-copy small")].map((x) => ({
        color: getComputedStyle(x).color,
        background: getComputedStyle(x.closest("[data-ride-product]")).backgroundColor,
      })),
      sources: [...el.querySelectorAll(".ride-hub__activity-list small")].map((x) => x.textContent),
      icons: [...el.querySelectorAll("[data-ride-icon-slot]")].map((slot) => {
        const icon = slot.querySelector("svg");
        return {
          slot: info(slot),
          artwork: icon ? info(icon) : null,
          name: slot.dataset.rideIcon,
          accent: slot.dataset.rideIconAccent,
          stroke: icon?.getAttribute("stroke-width"),
          fill: icon?.getAttribute("fill"),
          viewBox: icon?.getAttribute("viewBox"),
        };
      }),
    };
  });
  assert.equal(metrics.theme, appearance);
  assert.equal(metrics.documentOverflow, 0);
  assert.deepEqual(metrics.label, titles);
  for (const p of metrics.product) {
    assert(
      p.width >= 48 && p.height >= 48 && p.left >= 0 && p.right <= width + 1 && p.overflow <= 1,
      JSON.stringify(p),
    );
    assert.equal(p.radius, "18px");
    assert(contrast(p.color, p.background) >= 4.5, JSON.stringify(p));
  }
  assert(Math.abs(metrics.product[2].width - metrics.product[3].width) < 1);
  assert.equal(metrics.product[2].top, metrics.product[3].top);
  assert.equal(metrics.product[4].top, metrics.product[5].top);
  for (const p of metrics.controls) {
    assert(
      p.height >= 48 && p.width >= 48 && p.left >= 0 && p.right <= width + 1,
      JSON.stringify(p),
    );
    assert.equal(p.radius, "999px");
  }
  for (const p of metrics.labels) assert(contrast(p.color, p.background) >= 4.5, JSON.stringify(p));
  assert(metrics.sources.includes("Legacy ride"));
  assert(metrics.sources.includes(expectedProduct));
  assert.deepEqual(
    metrics.icons.map(({ name, accent }) => [name, accent]),
    [
      ["goal", "mint"],
      ["mapPinned", "ice-blue"],
      ["navigation", "mint"],
      ["fuel", "champagne-gold"],
      ["hand", "lavender"],
      ["locateFixed", "dusty-rose"],
      ["carFront", "champagne-gold"],
    ],
  );
  const renderedAccents = new Map();
  for (const { slot, artwork, accent, stroke, fill, viewBox } of metrics.icons) {
    assert.deepEqual([slot.width, slot.height, artwork?.width, artwork?.height], [48, 48, 40, 40]);
    assert.deepEqual([stroke, fill, viewBox], ["1.8", "none", "0 0 24 24"]);
    assert.equal(artwork.left - slot.left, 4);
    assert.equal(artwork.top - slot.top, 4);
    assert(contrast(artwork.color, slot.background) >= 3, `${accent} on ${appearance}`);
    if (renderedAccents.has(accent)) assert.equal(renderedAccents.get(accent), artwork.color);
    renderedAccents.set(accent, artwork.color);
  }
  assert.equal(new Set(renderedAccents.values()).size, 5);
  await page.locator('[data-placement="RIDE_TOP"][data-state="ready"]').waitFor();
  assert.equal(await page.getByRole("link", { name: /My Rides/ }).count(), 1);
  assert(await page.getByRole("button", { name: /Pick Me Up/ }).isDisabled());
  assert(await page.getByRole("button", { name: /Offer Ride Services/ }).isDisabled());
  assert(!(await page.locator(".ride-hub").innerText()).includes("PRIVATE SAMPLE"));
  // Keep the tested width and use a full-height capture so fixed shell navigation
  // doesn't obscure mid-page content in the stitched visual evidence.
  const captureHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height: Math.max(900, captureHeight) });
  await page.screenshot({ path: join(root, file), fullPage: true, animations: "disabled" });
  record.push({ file, width, appearance, metrics });
  console.log(file + " PASS");
}
try {
  for (const appearance of appearances) {
    const context = await newRideContext({ colorScheme: "dark" });
    await context.addInitScript(
      ({ value, origin }) => {
        if (window.top === window && location.origin === origin)
          localStorage.setItem("hooma-web-appearance", value);
      },
      { value: appearance, origin: base },
    );
    const page = await context.newPage();
    for (const width of [320, 360, 375, 390, 393, 412, 430])
      await rendered(page, width, appearance, `web-${width}-${appearance}.png`);
    if (appearance === "light") await rendered(page, 768, appearance, "web-tablet-768-light.png");
    if (appearance === "carbon-dark")
      await rendered(page, 1440, appearance, "web-desktop-1440-carbon-dark.png");
    await context.close();
  }
  const context = await newRideContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
  });
  const page = await context.newPage();
  await page.goto(base + "/rides");
  await page.getByText(/Test pickup area.*Review pitch/).waitFor();
  await page.getByRole("link", { name: /Legacy stop/ }).click();
  await page.waitForURL((url) => /^\/rides\/offers\/[^/]+$/.test(url.pathname) && !url.search);
  await page.getByRole("heading", { name: /Legacy stop/ }).waitFor();
  await page.goBack();
  await page.getByRole("heading", { name: "Ride together." }).waitFor();

  const offers = page.getByRole("tab", { name: "Offers" });
  await offers.focus();
  await page.keyboard.press("ArrowRight");
  await page.getByText(/Test rider area.*Review station/).waitFor();
  assert.equal(
    await page.getByRole("tab", { name: "Requests" }).getAttribute("aria-selected"),
    "true",
  );
  const focus = await page
    .getByRole("tab", { name: "Requests" })
    .evaluate((x) => getComputedStyle(x).outlineStyle);
  assert.notEqual(focus, "none");
  await page.getByRole("tab", { name: "Offers" }).click();
  await page.getByRole("tab", { name: "Requests" }).click();
  await page.getByText(/Test rider area.*Review station/).waitFor();
  assert.equal(await page.getByText(/Test pickup area.*Review pitch/).count(), 0);

  await page.getByRole("link", { name: "View all" }).click();
  await page.waitForURL("**/rides/requests?view=activity");
  await page.getByText(/Test rider area.*Review station/).click();
  await page.waitForURL("**/rides/requests/*?version=v2");
  await page.getByRole("heading", { name: "Review station" }).waitFor();
  await page.getByText("Pickup area: Test rider area").waitFor();
  assert(!(await page.locator("main").innerText()).includes("PRIVATE SAMPLE"));
  await page.goBack();
  await page.goBack();
  await page.getByRole("tab", { name: "Requests", selected: true }).waitFor();

  await page.goto(base + "/rides/matchday");
  await page.waitForURL("**/rides/product/MATCHDAY_RIDE");
  await page.getByRole("link", { name: "Offer seats" }).click();
  await page.waitForURL(
    (url) =>
      url.pathname === "/register" &&
      url.searchParams.get("returnTo") === "/rides/product/MATCHDAY_RIDE?actor=OFFER",
  );
  await page.goto(base + "/rides/product/MATCHDAY_RIDE");
  await page.getByRole("link", { name: /Browse offers for Match Day/ }).click();
  await page.waitForURL("**/rides/offers?view=activity&product=MATCHDAY_RIDE");
  await page.getByText(/Review pitch/).waitFor();
  assert.equal(await page.getByText(/Legacy stop|Review crossing/).count(), 0);
  await page.goto(base + "/rides/anywhere");
  await page.getByText(/Anywhere Ride has been retired/).waitFor();
  await page.goto(base + "/rides/product/SPLIT_GAS?actor=REQUEST");
  await page.getByRole("heading", { name: "Ride option unavailable" }).waitFor();
  await page.goto(base + "/rides/product/PICK_ME_UP?actor=REQUEST");
  await page.getByText("Not available yet.", { exact: true }).waitFor();
  assert.equal(await page.locator("form").count(), 0);

  const partial = await context.newPage();
  const legacyGate = Promise.withResolvers();
  const currentGate = Promise.withResolvers();
  let failCurrent = true;
  // Start from a fresh page so prior offer reads cannot consume these intercepts.
  await partial.route(
    (url) => /^\/api\/public\/v1\/rides\/(?:v2\/)?offers$/.test(url.pathname),
    async (route) => {
      if (!new URL(route.request().url()).pathname.endsWith("/v2/offers")) {
        await legacyGate.promise;
        return route.continue();
      }
      if (!failCurrent) return route.continue();
      await currentGate.promise;
      return route.fulfill({
        status: 503,
        json: { error: { message: "Controlled offline response" } },
      });
    },
  );
  await partial.goto(base + "/rides", { waitUntil: "domcontentloaded" });
  await partial.getByText("Loading Ride activity…").waitFor();
  legacyGate.resolve();
  await partial.getByRole("link", { name: /Legacy stop/ }).waitFor();
  currentGate.resolve();
  await partial.getByRole("alert").filter({ hasText: "Controlled offline response" }).waitFor();
  assert(await partial.getByRole("link", { name: /Legacy stop/ }).isVisible());
  failCurrent = false;
  await partial.getByRole("button", { name: "Retry" }).click();
  await partial.getByText(/Test pickup area.*Review pitch/).waitFor();
  await partial.close();
  await page.goto(base + "/rides/requests?view=activity&product=MATCHDAY_RIDE");
  await page.getByText("No active requests yet.").waitFor();

  await page.goto(base + "/settings");
  await page.getByRole("radio", { name: /^Light/ }).click();
  await page.waitForFunction(() => document.documentElement.dataset.appearance === "light");
  await page.goto(base + "/rides?activity=requests");
  await page.getByRole("tab", { name: "Requests", selected: true }).waitFor();
  assert.equal(await page.locator("html").getAttribute("data-appearance"), "light");

  const login = await context.request.post(base + "/api/public/v1/auth/login", {
    headers: { origin: base },
    data: { loginUsername: process.env.R07_TEST_USERNAME, password: process.env.R07_TEST_PASSWORD },
  });
  assert.equal(login.status(), 200, await login.text());
  await page.goto(base + "/rides");
  await page.getByText("Legacy posting", { exact: true }).click();
  await page.getByRole("link", { name: "Post a legacy offer" }).click();
  await page.waitForURL((url) => url.pathname === "/rides/offers/new" && url.search === "");
  await page.getByRole("heading", { name: "Create a Ride offer" }).waitFor();
  assert(await page.locator("form").isVisible());
  await page.goBack();
  if (!(await page.getByRole("link", { name: "Post a legacy request" }).isVisible()))
    await page.getByText("Legacy posting", { exact: true }).click();
  await page.getByRole("link", { name: "Post a legacy request" }).click();
  await page.waitForURL((url) => url.pathname === "/rides/request" && url.search === "");
  await page.getByRole("heading", { name: "Request a Ride" }).waitFor();
  assert(await page.locator("form").isVisible());
  await page.goto(base + "/rides");
  await page.getByRole("link", { name: /My Rides/ }).click();
  await page.getByText("Legacy stop", { exact: false }).first().waitFor();
  const historyIcon = page.locator(".ride-recent-card__avatar img").first();
  await historyIcon.waitFor();
  await historyIcon.evaluate((image) => image.decode());
  assert(await historyIcon.evaluate((image) => image.naturalWidth > 0));
  await page.getByRole("button", { name: "Show Ride products" }).click();
  const productOffer = page.getByRole("article").filter({ hasText: "Review pitch" });
  await productOffer.getByText("Review pitch", { exact: true }).waitFor();
  const productRequest = page.getByRole("article").filter({ hasText: "Review station" });
  await productRequest.getByText("Review station", { exact: true }).waitFor();
  const manageOffer = productOffer.getByRole("link", { name: "Manage offer", exact: true });
  await manageOffer.click();
  await page.waitForURL("**/rides/offers/*?version=v2");
  await page.getByRole("heading", { name: "Review pitch" }).waitFor();
  await page.getByText(/From Test pickup area/).waitFor();
  await page.getByRole("heading", { name: "Manage this Ride" }).waitFor();
  const offerDetailUrl = page.url();
  const offerPath = new URL(offerDetailUrl).pathname;
  const passenger = await newRideContext({ viewport: { width: 390, height: 844 } });
  const signup = await passenger.request.post(base + "/api/public/v1/auth/register", {
    headers: { origin: base },
    data: {
      loginUsername: "r07passenger",
      displayUsername: "r07passenger",
      displayName: "Disposable Ride acceptance passenger",
      password: process.env.R07_TEST_PASSWORD,
    },
  });
  assert.equal(signup.status(), 201, await signup.text());
  const memberOffer = base + "/api/v1" + offerPath;
  const participation = await passenger.request.post(memberOffer + "/participations", {
    headers: { origin: base },
    data: { seatCount: 1 },
  });
  assert.equal(participation.status(), 201, await participation.text());
  const participationPath = memberOffer + "/participations/" + (await participation.json()).id;
  const accept = await context.request.post(participationPath + "/accept", {
    headers: { origin: base },
  });
  assert.equal(accept.status(), 200, await accept.text());
  const meeting = await context.request.put(participationPath + "/meeting-point", {
    headers: { origin: base },
    data: { label: "Disposable confidential meeting point", latitude: 36.4, longitude: 10.8 },
  });
  assert.equal(meeting.status(), 200, await meeting.text());
  await page.getByRole("button", { name: "Confirm departure" }).click();
  await page.getByText(/This Ride is closed/).waitFor();

  const passengerPage = await passenger.newPage();
  await passengerPage.goto(base + "/rides/mine");
  await passengerPage.getByRole("button", { name: "Show Ride products" }).click();
  await passengerPage.getByRole("link", { name: "View Ride participation" }).click();
  await passengerPage.waitForURL(offerDetailUrl);
  await passengerPage.getByText(/This Ride is closed/).waitFor();
  await passengerPage.getByText("Disposable confidential meeting point", { exact: true }).waitFor();
  assert.equal(await passengerPage.getByRole("heading", { name: "Manage this Ride" }).count(), 0);

  const guest = await newRideContext();
  const guestPage = await guest.newPage();
  await guestPage.goto(offerDetailUrl);
  await guestPage
    .getByText(/Ride offer not found|Ride offer could not be loaded/i)
    .first()
    .waitFor();
  assert.equal(
    await guestPage.getByText("Disposable confidential meeting point", { exact: true }).count(),
    0,
  );
  assert.equal(await guestPage.getByRole("heading", { name: "Manage this Ride" }).count(), 0);
  record.push({
    check: "V2 owner departure, accepted passenger history/meeting point, guest denial",
    result: "pass",
  });
  await guest.close();
  await passenger.close();
  await page.goto(base + "/rides");
  await page
    .getByRole("heading", { name: "Ride activity" })
    .evaluate((element) => element.scrollIntoView({ block: "center" }));
  assert(await page.getByRole("link", { name: "View all" }).isVisible());
  await page.screenshot({
    path: join(root, "web-phone-390-activity-viewport.png"),
    animations: "disabled",
  });
  await context.close();

  const bannerArt = "**/api/public/v1/banners/RIDE_TOP/artwork/**";
  for (const width of [320, 390]) {
    const mobile = await newRideContext({
      viewport: { width, height: 780 },
      colorScheme: "dark",
    });
    const screen = await mobile.newPage();
    let releaseArtwork;
    const artworkGate = new Promise((resolve) => {
      releaseArtwork = resolve;
    });
    await screen.route(bannerArt, async (route) => {
      await artworkGate;
      await route.continue();
    });
    await screen.goto(base + "/rides", { waitUntil: "domcontentloaded" });
    const banner = screen.locator('[data-placement="RIDE_TOP"]');
    const heading = screen.getByRole("heading", { name: "Ride together." });
    await heading.waitFor();
    await banner.waitFor({ state: "attached" });
    assert(!(await banner.isVisible()));
    assert.equal(await banner.getAttribute("data-state"), "loading");
    const loadingTop = (await heading.boundingBox()).y;
    await screen.screenshot({ path: join(root, `web-${width}-banner-loading.png`) });
    releaseArtwork();
    await screen.getByRole("img", { name: "Disposable Ride banner QA artwork" }).waitFor();
    assert.equal(await banner.getAttribute("data-state"), "ready");
    assert((await heading.boundingBox()).y > loadingTop);
    const nav = screen.locator(".hooma-bottom-nav");
    assert.equal(await nav.evaluate((x) => getComputedStyle(x).position), "fixed");
    await screen.screenshot({ path: join(root, `web-${width}-banner-ready.png`) });
    const bottom = screen.getByRole("button", { name: "Refresh", exact: true });
    await bottom.waitFor();
    await screen.mouse.move(width / 2, 350);
    for (let step = 0; step < 6; step++) {
      await screen.mouse.wheel(0, 340);
      await screen.waitForTimeout(70);
      if (await bottom.evaluate((x) => x.getBoundingClientRect().bottom < innerHeight)) break;
    }
    await screen.waitForFunction(() => window.scrollY > 100);
    assert(
      await bottom.evaluate((x) => {
        const r = x.getBoundingClientRect();
        return (
          r.top >= 0 &&
          r.bottom <= innerHeight &&
          x.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2))
        );
      }),
    );
    await screen.screenshot({ path: join(root, `web-${width}-real-scroll.png`) });
    await screen.mouse.wheel(0, -1400);
    await screen.waitForFunction(() => !document.querySelector(".hooma-bottom-nav--hidden"));
    await mobile.close();

    const unavailable = await newRideContext({
      viewport: { width, height: 780 },
      colorScheme: "dark",
    });
    const failed = await unavailable.newPage();
    await failed.route(bannerArt, (route) => route.abort("failed"));
    const failedArtwork = failed.waitForEvent("requestfailed", (request) =>
      request.url().includes("/banners/RIDE_TOP/artwork/"),
    );
    await failed.goto(base + "/rides", { waitUntil: "domcontentloaded" });
    await failedArtwork;
    const unavailableHeading = failed.getByRole("heading", { name: "Ride together." });
    await unavailableHeading.waitFor();
    await failed.locator('[data-placement="RIDE_TOP"]').waitFor({ state: "detached" });
    assert(Math.abs((await unavailableHeading.boundingBox()).y - loadingTop) <= 1);
    await failed.screenshot({ path: join(root, `web-${width}-banner-unavailable.png`) });
    await unavailable.close();
    record.push({
      check:
        "Managed RIDE_TOP real artwork, delayed loading, unavailable artwork, fixed navigation and real scroll",
      width,
      result: "pass",
    });
  }

  const tg = await newRideContext({
    viewport: { width: 393, height: 780 },
    colorScheme: "dark",
  });
  await tg.addInitScript((origin) => {
    if (window.top !== window || location.origin !== origin) return;
    localStorage.setItem("hooma-web-appearance", "system");
    let back = null;
    window.Telegram = {
      WebApp: {
        initData: "",
        colorScheme: "dark",
        ready() {},
        expand() {},
        viewportHeight: 740,
        viewportStableHeight: 740,
        safeAreaInset: { top: 20, bottom: 12, left: 0, right: 0 },
        contentSafeAreaInset: { top: 8, bottom: 7, left: 0, right: 0 },
        BackButton: {
          show() {
            document.documentElement.dataset.testBack = "shown";
          },
          hide() {
            delete document.documentElement.dataset.testBack;
          },
          onClick(cb) {
            back = cb;
          },
          offClick(cb) {
            if (back === cb) back = null;
          },
        },
      },
    };
    window.invokeFixtureTelegramBack = () => back?.();
  }, base);
  const tgLogin = await tg.request.post(base + "/api/public/v1/auth/login", {
    headers: { origin: base },
    data: { loginUsername: process.env.R07_TEST_USERNAME, password: process.env.R07_TEST_PASSWORD },
  });
  assert.equal(tgLogin.status(), 200, await tgLogin.text());
  const tgPage = await tg.newPage();
  await rendered(tgPage, 393, "system", "telegram-compatible-393-system.png", "Split Gas");
  assert.equal(await tgPage.locator("html").getAttribute("data-telegram-runtime"), "active");
  assert.equal(
    await tgPage
      .locator("html")
      .evaluate((x) => x.style.getPropertyValue("--hooma-safe-area-inset-bottom")),
    "12px",
  );
  await tgPage.getByRole("link", { name: /On My Way/ }).click();
  await tgPage.waitForURL("**/rides/product/ON_MY_WAY?actor=OFFER");
  await tgPage.getByRole("heading", { name: "Create On My Way" }).waitFor();
  await tgPage.waitForFunction(() => document.documentElement.dataset.testBack === "shown");
  await tgPage.evaluate(() => window.invokeFixtureTelegramBack());
  await tgPage.waitForURL((url) => url.pathname.replace(/\/+$/, "") === "/rides");
  await tgPage.getByRole("heading", { name: "Ride together." }).waitFor();
  assert.deepEqual(retiredArtworkRequests, []);
  assert.deepEqual(historyArtworkFailures, []);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(appConsoleErrors, []);
  record.push({
    check: "No retired artwork requests or application errors; retained history artwork decoded",
    result: "pass",
  });
  console.log(
    "Behavior PASS: live Offers/Requests, legacy details, explicit product routes, reserved and invalid states, keyboard focus, rapid tab switching, live theme choice, browser and Telegram back, loading/error/retry, empty, authenticated My Rides, accepted passenger history and guest denial, managed banner loading/unavailable states and narrow scrolling.",
  );
} finally {
  await writeFile(join(root, "browser-results.json"), JSON.stringify(record, null, 2));
  await Promise.allSettled(contexts.map((context) => context.close()));
  await browser.close();
}
