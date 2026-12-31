import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";
import { readPitchCss } from "./helpers/read-pitch-css.ts";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Pitch discovery renders every approved item through one reusable collector ticket", () => {
  const page = source("packages/frontend/src/pitch/PitchPage.tsx");
  const ticket = source("packages/frontend/src/pitch/PitchTicket.tsx");

  assert.match(page, /<PitchTicket item=\{item\}/);
  assert.doesNotMatch(page, /pitch-rental-card/);
  assert.match(ticket, /t\("rental"\)/);
  assert.match(ticket, /<h2 className="pitch-ticket__name" dir="auto">/);
  assert.doesNotMatch(ticket, /FitSingleLineText/);
  assert.match(ticket, /<\/BadgeHeading>\s*<a/);
  assert.equal(ticket.match(/<BadgeHeading/g)?.length, 1);
  assert.match(ticket, /\/pitch\/\$\{item\.place\.id\}/);
});

test("Pitch ticket uses canonical ordered Place images and supplied Pitch branding", async () => {
  const ticket = source("packages/frontend/src/pitch/PitchTicket.tsx");
  const css = await readPitchCss(
    new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url),
  );

  assert.match(ticket, /item\.place\.images\.map\(\(image\) => image\.imageUrl\)/);
  assert.match(ticket, /item\.place\.imageUrl/);
  assert.match(ticket, /referrerPolicy="no-referrer"/);
  assert.match(ticket, /onError=\{showNextImage\}/);
  assert.match(ticket, /\/brand\/hooma-pitch-stub\.svg/);
  assert.doesNotMatch(ticket, /hooma-watch-stub/);
  assert.match(
    ticket,
    /className="pitch-ticket__resource-strip"[\s\S]*?<img src="\/brand\/hooma-play-more\.png" alt=""/,
  );
  assert.match(css, /\.pitch-ticket__stub img \{[\s\S]*?object-fit:\s*contain/);
  assert.match(css, /\.pitch-ticket__photo > img \{[\s\S]*?object-fit:\s*cover/);
});

test("Pitch ticket presents the canonical hourly rental rate without fallback pricing", () => {
  const ticket = source("packages/frontend/src/pitch/PitchTicket.tsx");
  const pricing = source("packages/frontend/src/pitch/pricing.ts");

  // Field pricing is the only public price; the legacy venue-wide rate is never presented.
  assert.doesNotMatch(ticket, /item\.hourlyRateMinor/);
  assert.doesNotMatch(ticket, /HOURLY RATE/);
  assert.match(ticket, /resourceStartingRate \? t\("perHour"\) : ""/);
  assert.match(ticket, /resourcePricing\?\.startingRate/);
  assert.match(ticket, /t\("startingRate"\)/);
  assert.match(ticket, /t\("ratesPending"\)/);
  assert.match(ticket, /t\("bookPitch"\)/);
  assert.doesNotMatch(ticket, /FULL PITCH RENTAL/);
  assert.doesNotMatch(ticket, /hasHourlyRate/);
  assert.doesNotMatch(ticket, /45\s*TND|45 TND/);
  assert.doesNotMatch(pricing, /Contact for price/);
});

test("Pitch ticket preserves supplied side artwork and the logo divider without fabricated facts", async () => {
  const ticket = source("packages/frontend/src/pitch/PitchTicket.tsx");
  const css = await readPitchCss(
    new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url),
  );

  assert.match(ticket, /\/brand\/hooma-pitch-stub\.svg/);
  assert.match(ticket, /pitch-ticket__resource-strip/);
  assert.doesNotMatch(ticket, />\s*7v7\s*</);
  assert.doesNotMatch(ticket, />\s*Artificial\s*</);
  assert.doesNotMatch(ticket, />\s*Outdoor\s*</);
  assert.match(css, /\.pitch-ticket__resource-strip/);
  assert.match(
    css,
    /@media \(max-width: 719px\)[\s\S]*?\.pitch-directory \{[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\)/,
  );
});

test("Pitch divider ships the exact approved decodable PNG rather than the corrupt prior blob", () => {
  const logo = readFileSync(
    new URL("../apps/web/public/brand/hooma-play-more.png", import.meta.url),
  );
  assert.equal(logo.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(logo.readUInt32BE(16), 510);
  assert.equal(logo.readUInt32BE(20), 512);
  assert.equal(
    createHash("sha256").update(logo).digest("hex"),
    "d4fc4f76cf3295a86e6d09722bed7e7fd4199405b3a50476a037f296d59430c4",
  );
});

test("Pitch ticket keeps unbounded content and the booking affordance within its columns", async () => {
  const css = await readPitchCss(
    new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url),
  );
  const root = postcss.parse(css);
  const rule = (selector) => {
    const matches = [];
    root.walkRules((node) => {
      if (node.selectors.includes(selector)) matches.push(node.toString());
    });
    assert.ok(matches.length, `Missing rule ${selector}`);
    return matches.join("\n");
  };
  for (const selector of [
    ".pitch-ticket__name",
    ".pitch-ticket__location",
    ".pitch-ticket__facts dd",
  ]) {
    assert.match(rule(selector), /overflow-wrap:\s*anywhere/);
    assert.doesNotMatch(
      rule(selector),
      /white-space:\s*nowrap|text-overflow:\s*ellipsis|overflow:\s*hidden/,
    );
  }
  assert.match(rule(".pitch-ticket__book"), /min-height:\s*48px/);
  assert.match(rule(".pitch-ticket__book"), /width:\s*min\(100%, 220px\)/);
  assert.doesNotMatch(rule(".pitch-ticket__book"), /white-space:\s*nowrap/);
  assert.match(rule(".pitch-ticket__rate-value--pending strong"), /font-size:\s*clamp\(0.875rem/);
  assert.match(
    rule(".pitch-ticket__link:focus-visible"),
    /outline:\s*2px solid var\(--app-focus\)/,
  );
});

test("the rendered canonical ticket preserves verification truth, dynamic content and existing navigation", async () => {
  const React = await import("react");
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true });
  try {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { PitchTicket } = await import("../packages/frontend/src/pitch/PitchTicket.tsx");
    const item = {
      id: "fixture-pitch",
      directorySource: "OWNER",
      hasActiveVerifiedOwnership: false,
      resourcePricing: { rates: [], startingRate: null },
      place: {
        id: "fixture-place",
        submissionOrigin: "OWNER",
        name: "ملعب الأصدقاء — Centre sportif international",
        address: "شارع فرحات حشاد — La Goulette",
        city: "Tunis",
        houma: "La Goulette",
        phone: null,
        email: "reservations@example.test",
        images: [],
        imageUrl: null,
      },
    };
    const render = (value) =>
      renderToStaticMarkup(React.createElement(PitchTicket, { item: value }));
    const pending = render(item);
    assert.match(pending, /href="\/pitch\/fixture-place"/);
    assert.ok(pending.includes(item.place.name));
    assert.ok(pending.includes(item.place.address));
    assert.ok(pending.includes(item.place.email));
    assert.match(pending, /aria-label="Owner Unverified"/);
    assert.doesNotMatch(pending, /m5 12.5 4.2 4.2L19 7/);
    assert.match(pending, /pitch-ticket__rate-value--pending/);
    assert.match(pending, /Rates being set/);
    assert.match(pending, /Pitch photo unavailable/);
    const verified = render({
      ...item,
      hasActiveVerifiedOwnership: true,
      resourcePricing: { rates: [], startingRate: { amountMinor: 50000, currency: "TND" } },
    });
    assert.match(verified, /aria-label="Verified Owner"/);
    assert.doesNotMatch(verified, /aria-label="Owner Unverified"/);
    assert.match(verified, /<strong>50<\/strong>/);
    assert.doesNotMatch(verified, /rate-value--pending/);
    const fanVerified = render({
      ...item,
      place: { ...item.place, submissionOrigin: "FANHUB" },
      hasActiveVerifiedOwnership: true,
    });
    assert.doesNotMatch(fanVerified, /aria-label="By Fan"/);
    assert.equal((fanVerified.match(/class="hooma-badge"/g) || []).length, 1);
    assert.match(fanVerified, /aria-label="Verified Owner"/);
    assert.match(fanVerified, /By Fan/);
    assert.doesNotMatch(fanVerified, /aria-label="By Owner"/);
  } finally {
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else delete globalThis.React;
  }
});
