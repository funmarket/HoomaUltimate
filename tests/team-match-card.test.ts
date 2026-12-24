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

test("Match card shows each side's games played, Coach and Community only when given", () => {
  const html = renderToStaticMarkup(
    React.createElement(TeamMatchCard, {
      home: {
        id: "a",
        name: "Raiders",
        gamesPlayed: 2,
        coach: { displayName: "Sam Lee", photoUrl: "https://media.test/sam.webp" },
        community: { name: "Fun Market FC" },
      },
      away: {
        id: "b",
        name: "Hawks",
        gamesPlayed: 0,
        coach: { displayName: "Ana Cruz", photoUrl: null },
      },
      statusLabel: "Confirmed",
      dateLabel: "Dec 9",
    }),
  );
  assert.match(html, /GM: 2/);
  assert.match(html, /GM: 0/);
  assert.match(html, /src="https:\/\/media\.test\/sam\.webp"/);
  assert.match(html, /<span aria-hidden="true"[^>]*>AC<\/span>/);
  assert.match(html, /Fun Market FC/);
  // Both sides keep a Community row; the side without one shows a dash so rows stay aligned.
  assert.equal((html.match(/team-match-card__community/g) ?? []).length, 2);
  assert.match(html, /team-match-card__community">—</);
  assert.equal((html.match(/team-match-card__coach"/g) ?? []).length, 2);
  const plain = renderToStaticMarkup(
    React.createElement(TeamMatchCard, { ...sides, statusLabel: "Pending", dateLabel: "Dec 9" }),
  );
  assert.doesNotMatch(plain, /GM:|team-match-card__coach|team-match-card__community/);
});

test("An undecided side shows its label without an invented crest, and a score can replace VS", () => {
  const html = renderToStaticMarkup(
    React.createElement(TeamMatchCard, {
      home: sides.home,
      away: null,
      openLabel: "Bye",
      centerLabel: "2-1",
      statusLabel: "Bye",
      dateLabel: "Advances to the next round",
    }),
  );
  assert.match(html, /team-match-card__side--open/);
  assert.match(html, /<strong>Bye<\/strong>/);
  assert.match(html, />2-1</);
  assert.doesNotMatch(html, />VS</);
  assert.doesNotMatch(html, /alt="Bye crest"/);
  assert.match(html, /aria-label|Raiders/);
});

test("A live fixture displays the supplied score and clock with only resolved Team destinations", () => {
  const html = renderToStaticMarkup(
    React.createElement(TeamMatchCard, {
      ...sides,
      homeHref: "/teams/a",
      statusLabel: "Paused",
      phaseLabel: "Paused",
      clockLabel: "24:08",
      centerLabel: "2:1",
      scoreVisible: true,
      paused: true,
      dateLabel: "Dec 16",
    }),
  );
  assert.match(html, /team-match-card__identity-link" href="\/teams\/a"/);
  assert.equal((html.match(/team-match-card__identity-link/g) ?? []).length, 1);
  assert.match(html, /data-score="true">2:1/);
  assert.equal((html.match(/aria-label="Match clock"/g) ?? []).length, 1);
  assert.match(html, /data-paused="true" aria-label="Match clock"><bdi>24:08<\/bdi><\/p>/);
});
