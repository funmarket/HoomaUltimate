import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the HOOMA User Card is independent of the Gamers card and contains scrolling without clipping modal content", async () => {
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
  assert.match(css, /\.user-card\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(css, /\.user-card__panel\s*\{[^}]*border-radius:\s*8px 22px 8px 22px/s);
  assert.match(css, /\.user-card__portrait\s*\{[^}]*border-radius:\s*5px 18px 5px 18px/s);
  assert.match(
    css,
    /\.user-card__actions\s*\{[^}]*grid-template-columns:\s*minmax\(0, 0.5fr\) minmax\(0, 1fr\)/s,
  );
  assert.match(css, /border-radius:\s*3px 12px 3px 12px/);
  assert.match(sheet, /\{action \? \(\s*<p className="user-card__profile-link">/);
  assert.match(sheet, /className="user-card__primary" to=\{profileHref\} onClick=\{onClose\}/);
  assert.match(css, /overscroll-behavior:\s*contain/);
  assert.doesNotMatch(
    css,
    /min-height:\s*(?:2[0-9]{2}|[3-9][0-9]{2})px/,
    "the card grows with its content",
  );
  assert.match(sheet, /identity\.bio/);
  assert.match(sheet, /team\.badgeUrl/);
  assert.match(play, /listing\.pitchYellowCard/);
  assert.doesNotMatch(play, /user-card__record|recorded - attended/);
  assert.doesNotMatch(sheet, /kind="rating"|user-card__rating|>84</);
  assert.match(sheet, /profile\?\.scoreHasOutcomes\s*\?\s*profile\.player\?\.overallRating/);
  assert.match(css, /\.user-card__teams\s*\{[^}]*flex-wrap:\s*nowrap;[^}]*overflow-x:\s*auto/s);
  assert.match(sheet, /profileApi\.publicByUsername\(username, controller\.signal\)/);
  assert.match(sheet, /profile\?\.playAttendance\?\.attended/);
  assert.match(sheet, /user-card__cards/);
  assert.match(sheet, /user-card__score--attendance/);
  assert.match(sheet, /"HOOMA Score",\s*"Attendance"/);
  assert.doesNotMatch(sheet, /"Total HOOMA Score"|"Attendance Count"/);
});

test("the opened Whistle conversation spans the whole actions row and can be closed", async () => {
  const panel = await read("apps/web/src/profile/UserWhistlePanel.tsx");
  const css = await read("apps/web/src/profile/user-card.css");
  assert.match(css, /\.profile-whistle--sheet\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/s);
  assert.match(
    panel,
    /aria-label=\{arabicCard \? t\("close", "Close Whistle"\) : "Close Whistle"\}/,
  );
  assert.match(panel, /aria-expanded=\{open\}/);
});

test("the approved card puts green Goals between Attended and No-shows without fabricating a total", async () => {
  const [sheet, css] = await Promise.all([
    read("apps/web/src/profile/UserCardSheet.tsx"),
    read("apps/web/src/profile/user-card.css"),
  ]);
  assert.match(sheet, /<span>HOOMA CARD<\/span>/);
  assert.match(
    sheet,
    /kind="attended"[\s\S]*<Stat kind="goals" label=\{goals\} value=\{statNumber\(profile\?\.goalsScored\)\} \/>[\s\S]*kind="no-shows"/,
  );
  assert.match(css, /\[data-stat="goals"\]\s*\{\s*--uc-ribbon:\s*#13633b;/);
});
