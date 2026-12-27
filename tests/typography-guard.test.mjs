import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const REPO_ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const STYLE_ROOTS = ["apps", "packages"];

const CANONICAL_SIZE_TOKEN =
  /var\(--hooma-ui-(?:page-title|section-title|card-title|body|body-large|meta|eyebrow|readable-min)\b/;
const INPUT_FLOOR = /^max\(\s*(?:1rem\s*,\s*16px|16px\s*,\s*1rem)\s*\)$/;
const ALLOWED_FONT_SHORTHAND = /^(?:inherit|initial|unset|revert|-apple-system-body)$/;

/**
 * Approved artwork stylesheets are not restyled to the UI text scale
 * (Driver Card and Passport compositions). Pitch and Watch tickets currently share
 * files with regular discovery UI, so those files stay guarded in BASELINE_LIMITS.
 */
const ARTWORK_EXCEPTIONS = new Set([
  "apps/web/src/profile/passport/passport-driver-card.css",
  "apps/web/src/profile/profile.css",
  "packages/frontend/src/arena/gladiators/gladiator-card.css",
  "packages/frontend/src/arena/passport/passport-foot.css",
  "packages/frontend/src/arena/passport/passport-parts.css",
  "packages/frontend/src/arena/passport/passport.css",
  "packages/frontend/src/rides/driver-card/driver-card.css",
  "packages/frontend/src/rides/driver-card/driver-licence.css",
]);

/**
 * Per-file ratchet limits: [nonTokenSizes, under12px, weightsOver700].
 * Counts may only go down. Any stylesheet not listed here (including every new
 * stylesheet) must be [0, 0, 0].
 */
const BASELINE_LIMITS = {
  "apps/web/src/account/account.css": [18, 1, 6],
  "apps/web/src/admin/admin.css": [11, 0, 11],
  "apps/web/src/admin/page-banner-manager.css": [3, 0, 4],
  "apps/web/src/entity-lifecycle.css": [1, 0, 1],
  "apps/web/src/hooma-membership.css": [2, 0, 2],
  "apps/web/src/profile/driver-registration.css": [19, 3, 2],
  "apps/web/src/profile/pitch-owner-profile.css": [1, 0, 0],
  "apps/web/src/profile/user-card.css": [18, 2, 10],
  "apps/web/src/profile/user-whistle-sheet.css": [2, 0, 1],
  "apps/web/src/styles.css": [16, 0, 5],
  "apps/web/src/theme.css": [5, 0, 0],
  "packages/frontend/src/arena/arena-form.css": [3, 0, 0],
  "packages/frontend/src/arena/arena-list.css": [3, 0, 0],
  "packages/frontend/src/arena/arena-page.css": [1, 0, 0],
  "packages/frontend/src/arena/catalogue/challenge-type.css": [1, 0, 0],
  "packages/frontend/src/arena/challenges/arena-challenges.css": [8, 0, 1],
  "packages/frontend/src/arena/challenges/versus-card.css": [7, 0, 0],
  "packages/frontend/src/arena/live/arena-live.css": [6, 0, 0],
  "packages/frontend/src/athletes/active-athletes.css": [2, 1, 2],
  "packages/frontend/src/athletes/athletes-calendar.css": [7, 3, 6],
  "packages/frontend/src/athletes/athletes-hub-nav.css": [3, 0, 0],
  "packages/frontend/src/athletes/athletes-member-management.css": [2, 0, 2],
  "packages/frontend/src/athletes/athletes-photo-board.css": [6, 2, 2],
  "packages/frontend/src/athletes/athletes.css": [18, 2, 8],
  "packages/frontend/src/athletes/directory/directory.css": [7, 1, 0],
  "packages/frontend/src/communities/communities.css": [11, 2, 6],
  "packages/frontend/src/communities/community-media.css": [1, 0, 1],
  "packages/frontend/src/communities/community-membership.css": [3, 0, 3],
  "packages/frontend/src/communities/hooma-domain-links.css": [4, 0, 2],
  "packages/frontend/src/communities/hooma-page-semantic.css": [2, 0, 0],
  "packages/frontend/src/discovery/community-now.css": [9, 0, 2],
  "packages/frontend/src/discovery/hooma-now.css": [10, 1, 5],
  "packages/frontend/src/discovery/now-live-badge.css": [1, 0, 1],
  "packages/frontend/src/donations/donations.css": [2, 0, 0],
  "packages/frontend/src/events/formation-builder-pitch.css": [3, 1, 2],
  "packages/frontend/src/events/play-event-tools.css": [11, 0, 1],
  "packages/frontend/src/events/play-event.css": [28, 0, 13],
  "packages/frontend/src/events/play-form.css": [8, 0, 0],
  "packages/frontend/src/events/play-match.css": [6, 1, 0],
  "packages/frontend/src/events/play-player-listing.css": [17, 0, 9],
  "packages/frontend/src/events/play-referee-select.css": [2, 0, 0],
  "packages/frontend/src/events/play-steps.css": [6, 0, 0],
  "packages/frontend/src/events/play-switch.css": [2, 0, 0],
  "packages/frontend/src/events/play-theme.css": [1, 0, 0],
  "packages/frontend/src/events/play-venue.css": [1, 0, 0],
  "packages/frontend/src/events/play-visibility.css": [1, 0, 0],
  "packages/frontend/src/events/play-when.css": [2, 0, 0],
  "packages/frontend/src/events/play.css": [21, 2, 8],
  "packages/frontend/src/events/watch-event-detail.css": [14, 5, 5],
  "packages/frontend/src/formation/formation-pitch.css": [16, 9, 6],
  "packages/frontend/src/forms/hooma-form.css": [9, 0, 4],
  "packages/frontend/src/gear-up/gear-up.css": [1, 0, 21],
  "packages/frontend/src/maps/osm-address.css": [3, 0, 0],
  "packages/frontend/src/maps/osm-raster-map.css": [4, 2, 0],
  "packages/frontend/src/officiating/private-referee.css": [1, 0, 1],
  "packages/frontend/src/officiating/referee-appointment.css": [7, 0, 0],
  "packages/frontend/src/officiating/referee-board-card.css": [16, 1, 11],
  "packages/frontend/src/officiating/referee-board-panel.css": [3, 0, 0],
  "packages/frontend/src/officiating/referee-center.css": [7, 0, 0],
  "packages/frontend/src/page-banner/page-banner.css": [2, 0, 0],
  "packages/frontend/src/pitch/pitch-booking-operations.css": [1, 0, 0],
  "packages/frontend/src/pitch/pitch-calendar.css": [11, 2, 8],
  "packages/frontend/src/pitch/pitch-claims-and-place-details.css": [1, 0, 2],
  "packages/frontend/src/pitch/pitch-correction-ui.css": [14, 1, 5],
  "packages/frontend/src/pitch/pitch-detail-bookings.css": [21, 3, 15],
  "packages/frontend/src/pitch/pitch-detail-cards.css": [4, 1, 3],
  "packages/frontend/src/pitch/pitch-directory-submission.css": [5, 0, 2],
  "packages/frontend/src/pitch/pitch-layout.css": [1, 0, 1],
  "packages/frontend/src/pitch/pitch-manage-dashboard.css": [11, 0, 4],
  "packages/frontend/src/pitch/pitch-resource-management.css": [6, 0, 4],
  "packages/frontend/src/pitch/pitch-search-discovery.css": [20, 1, 20],
  "packages/frontend/src/places/place-gallery.css": [2, 0, 1],
  "packages/frontend/src/places/place-source-tabs.css": [1, 0, 1],
  "packages/frontend/src/places/places.css": [38, 8, 17],
  "packages/frontend/src/requests/requests.css": [18, 0, 3],
  "packages/frontend/src/rides/card/ride-card.css": [11, 2, 0],
  "packages/frontend/src/rides/card/ride-trip-card.css": [2, 0, 1],
  "packages/frontend/src/rides/home/ride-home.css": [13, 1, 0],
  "packages/frontend/src/rides/mine/ride-mine.css": [1, 0, 0],
  "packages/frontend/src/rides/ride-form.css": [6, 1, 0],
  "packages/frontend/src/rides/rides.css": [8, 1, 0],
  "packages/frontend/src/teams/TeamLineupPitch.css": [0, 0, 9],
  "packages/frontend/src/teams/coach-control-room.css": [15, 0, 7],
  "packages/frontend/src/teams/team-challenge.css": [2, 0, 0],
  "packages/frontend/src/teams/team-game.css": [19, 0, 0],
  "packages/frontend/src/teams/team-match-card.css": [14, 1, 7],
  "packages/frontend/src/teams/team-media.css": [1, 0, 1],
  "packages/frontend/src/teams/team-offers.css": [2, 0, 1],
  "packages/frontend/src/teams/team-tabs.css": [1, 0, 1],
  "packages/frontend/src/teams/teams.css": [28, 1, 8],
  "packages/frontend/src/tournaments/tournament-bracket.css": [14, 0, 2],
  "packages/frontend/src/tournaments/tournament-registration.css": [10, 0, 0],
  "packages/frontend/src/tournaments/tournament-result.css": [4, 0, 0],
  "packages/frontend/src/tournaments/tournament-table.css": [7, 0, 1],
  "packages/frontend/src/tournaments/tournaments.css": [31, 0, 11],
  "packages/frontend/src/training/home-training.css": [3, 0, 0],
  "packages/frontend/src/training/run.css": [6, 0, 0],
  "packages/frontend/src/training/training-list.css": [5, 0, 0],
  "packages/frontend/src/training/training.css": [13, 0, 0],
  "packages/frontend/src/watch/cultural.css": [4, 1, 6],
  "packages/frontend/src/watch/watch.css": [17, 9, 11],
  "packages/frontend/src/whistle/whistle.css": [16, 6, 10],
  "packages/ui/src/appearance/controls.css": [3, 0, 0],
  "packages/ui/src/navigation/bottom-nav.css": [1, 1, 0],
};

function extractDeclarationBlocks(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks = [];
  const stack = [];
  let preludeStart = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === "{") {
      const prelude = clean.slice(preludeStart, i).trim();
      stack.push({ prelude, bodyStart: i + 1, hasChildBlock: false });
      if (stack.length >= 2) stack[stack.length - 2].hasChildBlock = true;
      preludeStart = i + 1;
    } else if (ch === "}") {
      const frame = stack.pop();
      if (frame && !frame.hasChildBlock && !frame.prelude.startsWith("@font-face")) {
        blocks.push({ prelude: frame.prelude, body: clean.slice(frame.bodyStart, i) });
      }
      preludeStart = i + 1;
    }
  }
  return blocks;
}

function hasSizeUnder12px(value) {
  for (const match of value.matchAll(/(\d+(?:\.\d+)?|\.\d+)(px|rem)\b/gi)) {
    const amount = Number(match[1]);
    const px = match[2].toLowerCase() === "rem" ? amount * 16 : amount;
    if (px < 12) return true;
  }
  return false;
}

function hasWeightOver700InShorthand(value) {
  for (const match of value.matchAll(/(?<![\w.-])(\d{3,4})(?![\w.%-])/g)) {
    const weight = Number(match[1]);
    if (weight > 700 && weight <= 1000) return true;
  }
  return false;
}

function analyzeTypographyCss(css) {
  let nonTokenSizes = 0;
  let under12px = 0;
  let weightsOver700 = 0;

  for (const block of extractDeclarationBlocks(css)) {
    for (const rawDecl of block.body.split(";")) {
      const decl = rawDecl.trim();
      if (!decl) continue;
      const colon = decl.indexOf(":");
      if (colon <= 0) continue;
      const prop = decl.slice(0, colon).trim().toLowerCase();
      const value = decl
        .slice(colon + 1)
        .trim()
        .replace(/\s+/g, " ");

      if (prop === "font-size") {
        if (
          !/^(?:inherit|initial|unset|revert)$/.test(value) &&
          !CANONICAL_SIZE_TOKEN.test(value) &&
          !INPUT_FLOOR.test(value)
        ) {
          nonTokenSizes++;
        }
        if (hasSizeUnder12px(value)) under12px++;
      } else if (prop === "font") {
        if (!ALLOWED_FONT_SHORTHAND.test(value) && !CANONICAL_SIZE_TOKEN.test(value)) {
          nonTokenSizes++;
        }
        const withoutLineHeight = value.replace(/\/\s*[\d.]+(?:px|rem|em|%)?/g, "");
        if (hasSizeUnder12px(withoutLineHeight)) under12px++;
        if (hasWeightOver700InShorthand(withoutLineHeight)) weightsOver700++;
      } else if (prop === "font-weight") {
        const weight = Number(value);
        if (Number.isFinite(weight) && weight > 700) weightsOver700++;
      }
    }
  }

  return [nonTokenSizes, under12px, weightsOver700];
}

function collectCssFiles() {
  const files = [];
  function walk(dir) {
    for (const entry of readdirSync(dir)) {
      if (entry === "node_modules" || entry === "dist") continue;
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith(".css")) {
        files.push(path.relative(REPO_ROOT, full).split(path.sep).join("/"));
      }
    }
  }
  for (const root of STYLE_ROOTS) walk(path.join(REPO_ROOT, root));
  return files.sort();
}

test("typography guard analyzer detects non-token sizes, sizes under 12px and weights over 700 while allowing canonical tokens", () => {
  assert.deepEqual(
    analyzeTypographyCss(`
      :root { --hooma-ui-body: 1rem; --hooma-ui-eyebrow: 0.75rem; }
      @supports (font: -apple-system-body) {
        html { font: -apple-system-body; }
      }
      body { font-size: var(--hooma-ui-body); font-weight: 400; }
      h1 { font-size: var(--hooma-ui-page-title); font-weight: 700; }
      input { font: inherit; font-size: max(1rem, 16px); }
      /* .ignored { font-size: 9px; font-weight: 900; } */
      @font-face { font-family: "Demo"; font-weight: 800; }
    `),
    [0, 0, 0],
  );

  assert.deepEqual(
    analyzeTypographyCss(`
      .a { font-size: 14px; font-weight: 800; }
      .b { font-size: 11px; }
      .c { font-size: 0.7rem; font-weight: 750; }
      .d { font: 900 clamp(10px, 3vw, 18px)/1.1 Georgia, serif; }
    `),
    [4, 3, 3],
  );
});

test("artwork exceptions and baseline limits reference existing, non-overlapping CSS files", () => {
  for (const file of ARTWORK_EXCEPTIONS) {
    assert.ok(existsSync(path.join(REPO_ROOT, file)), `Artwork exception does not exist: ${file}`);
    assert.equal(
      Object.hasOwn(BASELINE_LIMITS, file),
      false,
      `Artwork exception must not also appear in BASELINE_LIMITS: ${file}`,
    );
  }
  for (const file of Object.keys(BASELINE_LIMITS)) {
    assert.ok(existsSync(path.join(REPO_ROOT, file)), `Baseline entry does not exist: ${file}`);
  }
});

function evaluateRatchet(entries, limits) {
  const failures = [];
  const labels = ["nonTokenSizes", "under12px", "weightsOver700"];

  for (const [file, actual] of entries) {
    const limit = limits[file] ?? [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      if (actual[i] > limit[i]) {
        failures.push(`${file}: ${labels[i]} is ${actual[i]} (limit ${limit[i]})`);
      }
    }
  }

  return failures;
}

test("ratchet allows counts to decrease and rejects increases or non-zero new files", () => {
  const limits = { "apps/web/src/example.css": [3, 1, 2] };

  assert.deepEqual(
    evaluateRatchet(
      [
        ["apps/web/src/example.css", [2, 0, 1]],
        ["apps/web/src/brand-new.css", [0, 0, 0]],
      ],
      limits,
    ),
    [],
  );

  assert.deepEqual(
    evaluateRatchet(
      [
        ["apps/web/src/example.css", [4, 1, 3]],
        ["apps/web/src/brand-new.css", [1, 1, 0]],
      ],
      limits,
    ),
    [
      "apps/web/src/example.css: nonTokenSizes is 4 (limit 3)",
      "apps/web/src/example.css: weightsOver700 is 3 (limit 2)",
      "apps/web/src/brand-new.css: nonTokenSizes is 1 (limit 0)",
      "apps/web/src/brand-new.css: under12px is 1 (limit 0)",
    ],
  );
});

test("every stylesheet stays at or below its baseline typography counts and new files are zero", () => {
  const entries = collectCssFiles()
    .filter((file) => !ARTWORK_EXCEPTIONS.has(file))
    .map((file) => [file, analyzeTypographyCss(readFileSync(path.join(REPO_ROOT, file), "utf8"))]);

  const failures = evaluateRatchet(entries, BASELINE_LIMITS);

  assert.deepEqual(
    failures,
    [],
    `Typography guard violations (counts may only go down; new files must be zero):\n${failures.join("\n")}`,
  );
});
