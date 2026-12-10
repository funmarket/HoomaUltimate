import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TeamMatchCard } from "../packages/ui/dist/teams/TeamMatchCard.js";

const sides = {
  home: { id: "a", name: "Raiders", badgeUrl: "https://media.test/a.webp" },
  away: { id: "b", name: "Hawks" },
};

test("Match card shows both crests, VS, when, where and the whole-card link", () => {
  const html = renderToStaticMarkup(
    React.createElement(TeamMatchCard, {
      ...sides,
      statusLabel: "Confirmed",
      statusTone: "accent",
      dateLabel: "Dec 9, 2026, 2:36 PM",
      formatLabel: "FIVE V FIVE",
      venue: "Fun Market",
      href: "/teams/games/g1",
    }),
  );
  assert.match(html, /href="\/teams\/games\/g1"[^>]*aria-label="Raiders vs Hawks"/);
  assert.match(html, /team-match-card__status--accent[^>]*>Confirmed/);
  assert.match(html, /alt="Raiders crest"/);
  assert.match(html, /<span>HA<\/span>/);
  assert.match(html, />VS</);
  assert.match(html, /Dec 9, 2026, 2:36 PM/);
  assert.match(html, /FIVE V FIVE/);
  assert.match(html, /Fun Market/);
});

test("Match card without a link or actions renders no link and no action row", () => {
  const html = renderToStaticMarkup(
    React.createElement(TeamMatchCard, { ...sides, statusLabel: "Pending", dateLabel: "TBA" }),
  );
  assert.doesNotMatch(html, /team-match-card__link/);
  assert.doesNotMatch(html, /team-match-card__actions/);
  assert.doesNotMatch(html, /team-match-card__message/);
});

test("Match card renders its actions and message", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      TeamMatchCard,
      { ...sides, statusLabel: "Pending", dateLabel: "TBA", message: "Friendly?" },
      React.createElement("button", { type: "button", className: "primary" }, "Accept"),
    ),
  );
  assert.match(html, /team-match-card__message">Friendly\?/);
  assert.match(html, /team-match-card__actions"><button[^>]*>Accept/);
});
