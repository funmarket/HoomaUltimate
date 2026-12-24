import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Play player cards route to the canonical profile and use real React-owned actions", async () => {
  const [card, page, api, css, router, identityRoutes] = await Promise.all([
    read("packages/frontend/src/events/PlayPlayerCard.tsx"),
    read("packages/frontend/src/events/PlayPage.tsx"),
    read("packages/frontend/src/events/play-api.ts"),
    read("packages/frontend/src/events/play-player-listing.css"),
    read("apps/web/src/app/router/HoomaRouter.tsx"),
    read("apps/api/src/http/public-v1/router.ts"),
  ]);

  assert.match(
    card,
    /profileHref = `\/profile\/\$\{encodeURIComponent\(presentation\.username\)\}`/,
  );
  assert.match(card, /onClick=\{\(\) => onInvite\?\.\(listing\)\}/);
  assert.match(card, /onClick=\{\(\) => onHire\?\.\(listing\)\}/);
  assert.match(card, /t\("offerSpot"\)/);
  assert.match(card, /t\("recordMissing"\)/);
  assert.match(card, /listing\.attendance\.rate !== null/);
  assert.match(card, /listing\.pitchYellowCard \? \(/, "the Pitch yellow card has its own signal");
  assert.doesNotMatch(card, /pitchYellowCard[^\n]*attendance|attendance[^\n]*pitchYellowCard/);
  assert.doesNotMatch(card, /aria-disabled="true"/);
  assert.match(card, /aria-haspopup="dialog"/);
  assert.match(card, /onOpenProfile\(presentation\.username\)/);
  assert.match(card, /disabled=\{actionDisabled\}/);
  assert.match(card, /<\/a>\s+\)\}\s+\{!ownership && \(lookingForGame \|\| lookingForTeam\) \? \(/);
  assert.doesNotMatch(
    css,
    /\.play-player-card__profile-link\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0/s,
  );
  assert.doesNotMatch(css, /\.play-player-card__action-zone\s*\{[^}]*pointer-events:\s*none/s);
  assert.match(page, /onInvite=\{\(candidate\) => void startInvite\(candidate\)\}/);
  assert.match(page, /onHire=\{\(candidate\) => void startHire\(candidate\)\}/);
  assert.match(page, /actionDisabled=\{actionBusy\}/);
  assert.match(page, /playApi\.actionState\(\)/);
  assert.match(page, /playApi\.sendTeamOffer/);
  assert.match(page, /playApi\.sendEventInvite/);
  assert.match(page, /scrollIntoView/);
  assert.doesNotMatch(page, /sentOfferListingIds/);
  assert.match(api, /\/api\/v1\/play\/player-actions/);
  assert.match(api, /\/team-offer`/);
  assert.match(api, /\/event-invite`/);
  assert.match(router, /path="\/profile\/:username"/);
  assert.match(
    identityRoutes,
    /router\.use\(\s*"\/profiles",\s*createIdentityProfilePublicRouter\(container\.identityService,\s*container\.avatarService\)/,
  );
});

test("Play controls, player cards, and formation chrome use the same palette in every theme", async () => {
  const [page, listing, builder, formation] = await Promise.all(
    [
      "events/play.css",
      "events/play-player-listing.css",
      "events/formation-builder-pitch.css",
      "formation/formation-pitch.css",
    ].map((style) => read(`packages/frontend/src/${style}`)),
  );
  for (const stylesheet of [page, listing, builder, formation]) {
    assert.doesNotMatch(stylesheet, /\[(?:data-theme|data-appearance)\b|--hooma-paper-/);
  }

  assert.match(page, /\.play-view-tabs\s*\{[^}]*border-radius:\s*999px/s);
  assert.match(
    page,
    /\.play-view-tab\.is-active\s*\{[^}]*var\(--hooma-palette-accent\)[^}]*color:\s*var\(--hooma-palette-text\)/s,
  );
  assert.match(
    listing,
    /\.play-player-editor\s*\{[^}]*url\("\/teams\/lineup-stadium\.webp"\)[^}]*color:\s*var\(--hooma-on-artwork\)/s,
    "the availability card shares the Players card artwork",
  );
  assert.match(listing, /\.play-intent--team\s*\{[^}]*var\(--play-card-amber\)/s);
  assert.match(listing, /\.play-intent__button\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/s);
  assert.match(listing, /\.play-player-editor__action\s*\{[^}]*min-height:\s*48px/s);
  assert.doesNotMatch(
    listing,
    /play-player-editor__choice|play-looking-options/,
    "old rules are gone",
  );
  assert.match(
    listing,
    /\.play-team-offer textarea\s*\{[^}]*background:\s*var\(--hooma-field-fill\);[^}]*color:\s*var\(--hooma-field-ink\)/s,
  );
  assert.match(formation, /\.formation-pitch--stadium\s*\{[^}]*#010201/s);
});

test("Play recruitment cards reuse stadium artwork and keep facts separate from the action", async () => {
  const [card, css] = await Promise.all([
    read("packages/frontend/src/events/PlayPlayerCard.tsx"),
    read("packages/frontend/src/events/play-player-listing.css"),
  ]);
  assert.match(css, /url\("\/teams\/lineup-stadium\.webp"\)/);
  assert.match(card, /\) : null\}\s+<div className="play-player-card__facts">/);
  assert.match(
    card,
    /\b"findGame"\b|"findGame"/,
    "own card carries the two independent availability rows",
  );
  assert.doesNotMatch(card, /Update|Remove/, "no Update/Remove buttons on the card");
  assert.match(css, /\.play-player-card__intents\s*\{[^}]*grid-area:\s*intents/s);
  assert.match(css, /\.play-player-card__facts\s*\{[^}]*grid-area:\s*facts[^}]*flex-wrap:\s*wrap/s);
  assert.match(css, /\.play-player-card__actions\s*\{[^}]*grid-area:\s*action/s);
  assert.match(css, /\.play-looking-badge--team\s*\{[^}]*var\(--play-card-amber\)/s);
  assert.match(css, /--play-card-amber:\s*#ffbf00/i);
  assert.match(css, /\.play-player-card__action--offer\s*\{[^}]*var\(--play-card-amber\)/s);
  assert.doesNotMatch(
    css,
    /\.play-player-card\s*\{[^}]*(?:^|[^-])height:/s,
    "the card grows with its content",
  );
  assert.match(css, /grid-template-areas:\s*"identity identity"\s*"facts action"/);
  assert.match(css, /\.play-player-card\s*\{[^}]*color:\s*var\(--hooma-on-artwork\)/s);
  assert.doesNotMatch(
    css,
    /\.play-player-card__identity (?:strong|small)[^{]*\{[^}]*background:/s,
    "text sits on the artwork treatment, not on per-element rectangles",
  );
  assert.match(css, /\.play-player-card__action\s*\{[^}]*min-height:\s*44px/s);
  assert.match(css, /\.play-sheet__avatar\s*\{[^}]*width:\s*52px/s);
});
