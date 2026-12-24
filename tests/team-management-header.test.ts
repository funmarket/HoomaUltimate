import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TeamManagementHeader } from "../packages/ui/dist/teams/TeamManagementHeader.js";

const base = {
  eyebrow: "TEAM MANAGEMENT",
  title: "Coach Control Room",
  name: "Raiders",
  profileHref: "/teams/t1",
};

test("Management header shows banner, crest, place lines, slot content and profile link", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      TeamManagementHeader,
      {
        ...base,
        badgeUrl: "https://media.test/c.webp",
        bannerUrl: "https://media.test/b.webp",
        city: "Houma, LA",
        houma: "Raiders",
      },
      React.createElement("label", null, "Managed Team"),
    ),
  );
  assert.match(html, /alt="Raiders banner"/);
  assert.match(html, /alt="Raiders crest"/);
  assert.match(html, /Coach Control Room/);
  assert.match(html, /Houma, LA/);
  assert.match(html, /Managed Team/);
  assert.match(html, /href="\/teams\/t1"[^>]*>Open public Team profile/);
});

test("Management header falls back to the shared fallback banner and initials", () => {
  const html = renderToStaticMarkup(React.createElement(TeamManagementHeader, base));
  assert.match(html, /is-fallback/);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /<span>RA<\/span>/);
  assert.doesNotMatch(html, /<ul><\/ul>/);
});
