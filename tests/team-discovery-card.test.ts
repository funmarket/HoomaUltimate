import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TeamDiscoveryCard } from "../packages/ui/dist/teams/TeamDiscoveryCard.js";

const render = (props: Partial<React.ComponentProps<typeof TeamDiscoveryCard>> = {}) =>
  renderToStaticMarkup(
    React.createElement(TeamDiscoveryCard, {
      id: "team 1",
      name: "Medina FC",
      playerCount: 18,
      ...props,
    }),
  );

test("Discover card shows the banner, place lines, count and both actions", () => {
  const html = render({
    bannerUrl: "https://media.test/banner.webp",
    badgeUrl: "https://media.test/crest.webp",
    city: "Tunis",
    houma: "Houma Medina",
    motto: "More than a team.",
    challengeHref: "/teams/control?challengedTeamId=team%201",
  });
  assert.match(html, /team-media-banner has-image/);
  assert.match(html, /Public team/);
  assert.match(html, /Tunis/);
  assert.match(html, /Houma Medina/);
  assert.match(html, /More than a team\./);
  assert.match(html, /<b>18<\/b> players/);
  assert.match(html, /href="\/teams\/team%201"[^>]*>Medina FC/);
  assert.match(html, /data-light-action="view"[^>]*>View team/);
  assert.match(html, /data-light-action="challenge"[^>]*>.*Challenge/);
});

test("Discover card falls back to the shared artwork, hides empty places and the Challenge action", () => {
  const html = render({ playerCount: 1 });
  assert.match(html, /team-media-banner is-fallback/);
  assert.match(html, /Ready for the next challenge\./);
  assert.match(html, /<b>1<\/b> player</);
  assert.doesNotMatch(html, /team-discovery-places"><li/);
  assert.doesNotMatch(html, /data-light-action="challenge"/);
  assert.match(html, /data-light-action="view"/);
});

test("Discover card shows a photo-only member stack with the remaining count", () => {
  const html = render({
    playerCount: 8,
    memberPreview: [{ photoUrl: "https://media.test/a.webp" }, { photoUrl: null }],
  });
  assert.match(html, /team-discovery-stack/);
  assert.equal((html.match(/<img[^>]*media\.test\/a\.webp/g) ?? []).length, 1);
  assert.match(html, /<b>\+6<\/b>/);
  assert.doesNotMatch(render({ playerCount: 2 }), /team-discovery-stack/);
});
