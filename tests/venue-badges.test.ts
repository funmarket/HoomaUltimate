import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { badgeArtwork, type BadgeId } from "../packages/ui/src/badges/registry.js";
import {
  featuredBadge,
  publisherBadge,
  venueBadges,
} from "../packages/ui/src/badges/source-status.js";

test("venue badge facts preserve provenance independently from known verification", () => {
  assert.deepEqual(venueBadges({ submissionOrigin: "FANHUB", hasActiveVerifiedOwnership: true }), [
    "by-fan",
    "verified-owner",
  ]);
  assert.deepEqual(venueBadges({ submissionOrigin: "OWNER", hasActiveVerifiedOwnership: false }), [
    "by-owner",
    "owner-unverified",
  ]);
  assert.deepEqual(venueBadges({ submissionOrigin: "OWNER" }), ["by-owner"]);
  assert.deepEqual(venueBadges({ submissionOrigin: null }), ["source-pending"]);
  assert.deepEqual(venueBadges({ submissionOrigin: null, hasActiveVerifiedOwnership: true }), [
    "source-pending",
    "verified-owner",
  ]);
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
