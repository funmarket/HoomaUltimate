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
async function rendered(page, width, appearance, file) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(base + "/rides", { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Ride together." }).waitFor();
  await page.locator(".ride-hub__activity-list").waitFor();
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
    assert.equal(p.radius, "14px");
  }
  for (const p of metrics.labels) assert(contrast(p.color, p.background) >= 4.5, JSON.stringify(p));
  assert(metrics.sources.includes("Legacy ride"));
  assert(metrics.sources.includes("Match Day Ride"));
  assert.equal(await page.locator("[data-ride-icon-slot]").count(), 7);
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
    const context = await browser.newContext({ colorScheme: "dark" });
    contexts.push(context);
    await context.addInitScript(
      (value) => localStorage.setItem("hooma-web-appearance", value),
      appearance,
    );
    const page = await context.newPage();
    for (const width of [320, 360, 375, 390, 393, 412, 430])
      await rendered(page, width, appearance, `web-${width}-${appearance}.png`);
    if (appearance === "light") await rendered(page, 768, appearance, "web-tablet-768-light.png");
    if (appearance === "carbon-dark")
      await rendered(page, 1440, appearance, "web-desktop-1440-carbon-dark.png");
    await context.close();
  }
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
  });
  contexts.push(context);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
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
  await page.getByRole("heading", { name: "Ride request" }).waitFor();
  await page.getByText(/Test rider area.*Review station/).waitFor();
  assert(!(await page.locator(".ride-hub").innerText()).includes("PRIVATE SAMPLE"));
  await page.goBack();
  await page.goBack();
  await page.getByRole("tab", { name: "Requests", selected: true }).waitFor();

  await page.goto(base + "/rides/matchday");
  await page.waitForURL("**/rides/product/MATCHDAY_RIDE");
  await page.getByRole("link", { name: "Offer seats" }).click();
  await page.waitForURL("**/rides/product/MATCHDAY_RIDE?actor=OFFER");
  assert.equal(await page.locator("form").count(), 0);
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

  let unblock;
  const blocking = new Promise((resolve) => {
    unblock = resolve;
  });
  const pattern = "**/api/public/v1/rides/v2/offers?*";
  await page.route(
    pattern,
    async (route) => {
      await blocking;
      await route.fulfill({
        status: 503,
        json: { error: { message: "Controlled offline response" } },
      });
    },
    { times: 1 },
  );
  await page.goto(base + "/rides");
  await page.getByText("Loading Ride activity…").waitFor();
  unblock();
  await page.getByRole("alert").filter({ hasText: "Controlled offline response" }).waitFor();
  await page.getByRole("button", { name: "Retry" }).click();
  await page.getByText(/Test pickup area.*Review pitch/).waitFor();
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
  await page.getByRole("link", { name: /My Rides/ }).click();
  await page.getByText("Legacy stop", { exact: false }).first().waitFor();
  await page.goto(base + "/rides");
  await page
    .getByRole("heading", { name: "Ride activity" })
    .evaluate((element) => element.scrollIntoView({ block: "center" }));
  assert(await page.getByRole("link", { name: "View all" }).isVisible());
  await page.screenshot({
    path: join(root, "web-phone-390-activity-viewport.png"),
    animations: "disabled",
  });
  assert.equal(errors.length, 0, errors.join("\n"));
  await context.close();

  const tg = await browser.newContext({
    viewport: { width: 393, height: 780 },
    colorScheme: "dark",
  });
  contexts.push(tg);
  await tg.addInitScript(() => {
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
  });
  const tgPage = await tg.newPage();
  await rendered(tgPage, 393, "system", "telegram-compatible-393-system.png");
  assert.equal(await tgPage.locator("html").getAttribute("data-telegram-runtime"), "active");
  assert.equal(
    await tgPage
      .locator("html")
      .evaluate((x) => x.style.getPropertyValue("--hooma-safe-area-inset-bottom")),
    "12px",
  );
  await tgPage.getByRole("link", { name: /On My Way/ }).click();
  await tgPage.waitForURL("**/rides/product/ON_MY_WAY?actor=OFFER");
  await tgPage.waitForFunction(() => document.documentElement.dataset.testBack === "shown");
  await tgPage.evaluate(() => window.invokeFixtureTelegramBack());
  await tgPage.waitForURL((url) => url.pathname.replace(/\/+$/, "") === "/rides");
  await tgPage.getByRole("heading", { name: "Ride together." }).waitFor();
  console.log(
    "Behavior PASS: live Offers/Requests, legacy details, explicit product routes, reserved and invalid states, keyboard focus, rapid tab switching, live theme choice, browser and Telegram back, loading/error/retry, empty, authenticated My Rides, private fields not rendered.",
  );
} finally {
  await writeFile(join(root, "browser-results.json"), JSON.stringify(record, null, 2));
  await Promise.allSettled(contexts.map((context) => context.close()));
  await browser.close();
}
