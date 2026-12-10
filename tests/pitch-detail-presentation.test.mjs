import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readPitchCss } from "./helpers/read-pitch-css.ts";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Pitch discovery keeps navigation outside the page body and exposes only Add a Pitch", () => {
  const page = source("packages/frontend/src/pitch/PitchPage.tsx");

  assert.match(page, /href="\/pitch\/new"/);
  assert.match(page, /placementId="PITCH_TOP"/);
  assert.doesNotMatch(page, /<h1>PITCHES<\/h1>/);
  assert.match(page, /Add a Pitch/);
  assert.doesNotMatch(page, /aria-label="Pitch sections"/);
  assert.doesNotMatch(page, /className="pitch-actions"/);
});

test("Pitch detail follows the shared Place detail composition", () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");

  assert.match(detail, /<PlaceGallery place=\{place\} \/>/);
  assert.match(detail, /className="place-info-grid pitch-info-grid"/);
  assert.match(detail, />Address</);
  assert.match(detail, />Houma</);
  assert.match(detail, />Contact</);
  assert.match(detail, />About</);
  assert.match(detail, /View on map/);
  // The public price comes only from field pricing, never the legacy venue-wide rate.
  assert.match(
    detail,
    /formatPitchHourlyRate\(startingRate\.amountMinor, startingRate\.currency\)/,
  );
  assert.doesNotMatch(detail, /currentItem\.hourlyRateMinor/);
  assert.match(detail, /href=\{`\/pitch\/manage\?placeId=/);
  assert.doesNotMatch(detail, /pitch-detail-card/);
});

test("Pitch detail puts the gallery first, then full-width About and Address above the Houma/Contact row", () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");
  const at = (text) => detail.indexOf(text);

  assert.ok(at("<PlaceGallery") < at('className="place-info-grid pitch-info-grid"'));
  assert.ok(at("<span>About</span>") < at("<span>Address</span>"));
  assert.ok(at("<span>Address</span>") < at("<span>Houma</span>"));
  assert.ok(at("<span>Houma</span>") < at("<span>Contact</span>"));
  assert.equal(detail.match(/className="pitch-info-card--wide"/g)?.length, 2);
  assert.match(detail, /<strong dir="auto">\{place\.address\}<\/strong>/);
});

test("Pitch detail keeps Pitch-only navigation and ownership actions", () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");

  assert.match(detail, /aria-label="Pitch sections"/);
  assert.match(detail, /Own this pitch\?/);
  assert.match(detail, /CLAIM THIS PITCH/);
  assert.match(detail, /!hasActiveVerifiedOwnership/);
  assert.doesNotMatch(detail, /Back to Watch|Upcoming Watch events|WatchTicket|CulturalEventCard/);
});

test("Pitch detail uses Add a Pitch wording and dark outlined primary actions", async () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");
  const [pitchCss, detailCss] = await Promise.all([
    readPitchCss(new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url)),
    readPitchCss(new URL("../packages/frontend/src/pitch/pitch-detail.css", import.meta.url)),
  ]);
  const css = `${pitchCss}\n${detailCss}`;

  assert.match(detail, />\s*Add a Pitch\s*</);
  assert.doesNotMatch(detail, />\s*Suggest a Pitch\s*</);
  assert.match(css, /\.pitch-action--primary[\s\S]*?background:\s*#0b0c0a/);
  assert.match(css, /\.pitch-detail-action--primary[\s\S]*?background:\s*#0b0c0a/);
});
