import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { badgeArtwork, type BadgeId } from "../packages/ui/src/badges/registry.js";
import {
  featuredBadge,
  publisherBadge,
  venueBadge,
} from "../packages/ui/src/badges/source-status.js";

test("venue card displays exactly one badge, prioritizing confirmed verification", () => {
  assert.equal(
    venueBadge({ submissionOrigin: "FANHUB", hasActiveVerifiedOwnership: true }),
    "verified-owner",
  );
  assert.equal(
    venueBadge({ submissionOrigin: "OWNER", hasActiveVerifiedOwnership: false }),
    "owner-unverified",
  );
  assert.equal(venueBadge({ submissionOrigin: "OWNER" }), "by-owner");
  assert.equal(
    venueBadge({ submissionOrigin: "FANHUB", hasActiveVerifiedOwnership: false }),
    "by-fan",
  );
  assert.equal(venueBadge({ submissionOrigin: null }), "source-pending");
  assert.equal(
    venueBadge({ submissionOrigin: null, hasActiveVerifiedOwnership: true }),
    "verified-owner",
  );
  assert.equal(publisherBadge("VERIFIED_PLACE_OWNER"), "venue-published");
  assert.equal(publisherBadge("COMMUNITY_PUBLISHER"), "community-published");
  assert.equal(publisherBadge(null), undefined);
  assert.equal(featuredBadge(true), "featured");
  assert.equal(featuredBadge(false), undefined);
});

test("approved status pairs are inert SVGs with a localized label in every catalog", async () => {
  const ids: BadgeId[] = [
    "by-owner",
    "by-fan",
    "source-pending",
    "verified-owner",
    "owner-unverified",
    "venue-published",
    "community-published",
    "featured",
  ];
  const catalogs = await Promise.all(
    ["ar", "de", "en", "es", "fr", "it", "pt-BR"].map(
      (locale) => import(`../packages/ui/src/i18n/catalogs/${locale}/common.js`),
    ),
  );
  for (const id of ids) {
    const { pin, expanded } = badgeArtwork(id);
    for (const [path, size] of [
      [pin, "128 128"],
      [expanded, "420 112"],
    ]) {
      const svg = await readFile(new URL(`../apps/web/public${path}`, import.meta.url), "utf8");
      assert.ok(svg.includes(`viewBox="0 0 ${size}"`));
      assert.doesNotMatch(
        svg,
        /<(?:a\b|script\b|text\b|foreignObject\b)|\bhref=(?!"data:image\/png;base64,[A-Za-z0-9+/]+=*")|\bon\w+=/i,
      );
    }
    for (const catalog of catalogs) assert.ok(catalog.default.badges[id]);
  }
});

test("both cards anchor the single disclosure in their media grid row", async () => {
  const [shared, pitch, places] = await Promise.all(
    [
      "../packages/ui/src/badges/badges.css",
      "../packages/frontend/src/pitch/pitch-search-discovery.css",
      "../packages/frontend/src/places/places.css",
    ].map((file) => readFile(new URL(file, import.meta.url), "utf8")),
  );
  assert.match(
    shared,
    /\.hooma-photo-badge\s*\{[^}]*align-self:\s*start;[^}]*justify-self:\s*left;/,
  );
  assert.match(pitch, /\.pitch-ticket__link\s*\{[^}]*grid-template-rows:\s*subgrid;/);
  assert.match(pitch, /\.pitch-ticket > \.hooma-photo-badge\s*\{[^}]*grid-row:\s*3;/);
  assert.match(places, /\.place-directory-entry > \.hooma-photo-badge\s*\{[^}]*grid-row:\s*2;/);
  assert.doesNotMatch(shared, /\.hooma-badges\s*\{/);
});
