import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the HOOMA User Card is independent of the Gamers card and fits phones without a visible scrollbar", async () => {
  const [sheet, css, play, profile] = await Promise.all([
    read("apps/web/src/profile/UserCardSheet.tsx"),
    read("apps/web/src/profile/user-card.css"),
    read("apps/web/src/pages/PlayRoute.tsx"),
    read("apps/web/src/profile/profile.css"),
  ]);
  for (const source of [sheet, css, play]) {
    assert.doesNotMatch(source, /gamer-|gamers-page|--gamers-|user-card-sheet/);
  }
  assert.doesNotMatch(profile, /user-card-sheet/);
  assert.match(css, /\.user-card\s*\{[^}]*scrollbar-width:\s*none/s);
  assert.match(css, /\.user-card::-webkit-scrollbar\s*\{[^}]*display:\s*none/s);
  assert.match(css, /overscroll-behavior:\s*contain/);
  assert.doesNotMatch(
    css,
    /min-height:\s*(?:2[0-9]{2}|[3-9][0-9]{2})px/,
    "the card grows with its content",
  );
  assert.match(sheet, /identity\.bio/);
  assert.match(sheet, /team\.badgeUrl/);
  assert.match(play, /listing\.pitchYellowCard/);
  assert.match(play, /recorded - attended/);
});

test("the opened Whistle conversation spans the whole actions row and can be closed", () => {
  const panel = readFileSync("apps/web/src/profile/UserWhistlePanel.tsx", "utf8");
  const css = readFileSync("apps/web/src/profile/user-card.css", "utf8");
  assert.match(css, /\.profile-whistle--sheet\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/s);
  assert.match(panel, /aria-label="Close Whistle"/);
  assert.match(panel, /aria-expanded=\{open\}/);
});
