import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import pitchEnglish from "../packages/ui/src/i18n/catalogs/en/pitch.ts";
import { readPitchCss } from "./helpers/read-pitch-css.ts";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Pitch discovery keeps navigation outside the page body and exposes only Add a Pitch", () => {
  const page = source("packages/frontend/src/pitch/PitchPage.tsx");

  assert.match(page, /href="\/pitch\/new"/);
  assert.match(page, /placementId="PITCH_TOP"/);
  assert.doesNotMatch(page, /<h1>PITCHES<\/h1>/);
  assert.match(
    page,
    /href="\/pitch\/new">\s*<span aria-hidden="true">\+<\/span>\s*\{t\("addPitch"\)\}\s*<\/a>/,
  );
  assert.equal(pitchEnglish.addPitch, "Add a Pitch");
  assert.doesNotMatch(page, /aria-label=(?:"Pitch sections"|\{t\("sections"\)\})/);
  assert.doesNotMatch(page, /className="pitch-actions"/);
});

test("Pitch detail puts venue media first and retains contact and About", () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");

  assert.match(detail, /<PlaceGallery place=\{place\} \/>/);
  const contact = detail.indexOf('className="pitch-contact-card"');
  const gallery = detail.indexOf("<PlaceGallery");
  const about = detail.indexOf('className="pitch-detail-about"');
  assert.ok(gallery >= 0 && gallery < contact && contact < about);
  assert.match(
    detail,
    /<h2 id="pitch-address-heading">\s*<PinIcon[^>]*\/>\s*\{t\("address"\)\}\s*<\/h2>/,
  );
  assert.equal(pitchEnglish.address, "Address");
  assert.match(detail, />HOOMA:<\/strong>/);
  assert.match(detail, /className="pitch-contact-card__phone"/);
  assert.match(
    detail,
    /<h2 id="pitch-about-heading">\s*<InfoIcon\s*\/>\s*\{t\("about"\)\}\s*<\/h2>/,
  );
  assert.equal(pitchEnglish.about, "About");
  assert.match(detail, /<bdi>\{place\.houma \|\| t\("viewMap"\)\}<\/bdi>/);
  assert.equal(pitchEnglish.viewMap, "View on map");
  // The public price comes only from field pricing, never the legacy venue-wide rate.
  assert.match(
    detail,
    /formatPitchHourlyRate\(startingRate\.amountMinor, startingRate\.currency\)/,
  );
  assert.doesNotMatch(detail, /currentItem\.hourlyRateMinor/);
  assert.match(detail, /href=\{`\/pitch\/manage\?placeId=/);
  assert.doesNotMatch(detail, /pitch-detail-card/);
});

test("Pitch detail keeps Pitch-only navigation and ownership actions", () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");

  assert.match(detail, /className="pitch-detail-toolbar"/);
  assert.match(detail, /<PitchUpcomingGames key=\{place.id\} placeId=\{place.id\}/);
  assert.equal(pitchEnglish.sections, "Pitch sections");
  assert.match(detail, /Own this pitch\?/);
  assert.match(detail, /CLAIM THIS PITCH/);
  assert.match(detail, /!hasActiveVerifiedOwnership/);
  assert.doesNotMatch(detail, /Back to Watch|Upcoming Watch events|WatchTicket|CulturalEventCard/);
});

test("Pitch detail uses prefilled match creation and theme-aware booking actions", async () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");
  const [pitchCss, detailCss] = await Promise.all([
    readPitchCss(new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url)),
    readPitchCss(new URL("../packages/frontend/src/pitch/pitch-detail.css", import.meta.url)),
  ]);
  const css = `${pitchCss}\n${detailCss}`;

  assert.match(detail, /new URLSearchParams\(\{ type: "PLAY", placeId: place.id \}\)/);
  assert.match(detail, /document.getElementById\("pitch-book"\)\?\.scrollIntoView/);
  assert.equal(pitchEnglish.addPitch, "Add a Pitch");
  assert.doesNotMatch(detail, />\s*Suggest a Pitch\s*</);
  assert.match(
    css,
    /\.pitch-detail-action--primary\s*\{[^}]*background:\s*var\(--hooma-palette-accent\)/,
  );
  assert.match(
    css,
    /\.pitch-contact-card__phone\s*\{[^}]*border:\s*1px solid var\(--hooma-palette-outline\)/,
  );
});
