import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { readPitchCss } from "./helpers/read-pitch-css.js";

test("Pitch owner calendar uses shared light/dark colors and phone-size touch targets", async () => {
  const [pitchCss, detailCss, theme] = await Promise.all([
    readPitchCss(new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url), [
      "pitch-shared",
      "pitch-calendar",
      "pitch-calendar-blocks",
      "pitch-bookings",
    ]),
    readPitchCss(new URL("../packages/frontend/src/pitch/pitch-detail.css", import.meta.url), [
      "pitch-shared",
      "pitch-calendar",
      "pitch-calendar-blocks",
      "pitch-bookings",
    ]),
    readFile(new URL("../apps/web/src/theme.css", import.meta.url), "utf8"),
  ]);
  const calendarStyles = `${pitchCss}\n${detailCss}`;
  assert.match(calendarStyles, /--app-surface/);
  assert.match(calendarStyles, /--app-text-secondary/);
  assert.match(calendarStyles, /--app-positive/);
  assert.match(calendarStyles, /\.pitch-owner-calendar__slot\s*\{[^}]*box-sizing:\s*border-box/);
  assert.match(
    calendarStyles,
    /\.pitch-payment-receipt-action \.button--secondary[\s\S]*?--app-line-strong/,
  );
  assert.match(
    calendarStyles,
    /\.pitch-owner-calendar__block-toolbar button[\s\S]*?--hooma-ui-touch-target, 44px/,
  );
  assert.match(calendarStyles, /@media \(max-width: 520px\)/);
  assert.match(calendarStyles, /\.pitch-calendar-button[\s\S]*?min-height: 48px/);
  assert.match(calendarStyles, /\.pitch-owner-calendar__day,[\s\S]*?min-height: 68px/);
  assert.match(calendarStyles, /\.pitch-owner-calendar__day,[\s\S]*?min-height: 56px/);
  assert.doesNotMatch(calendarStyles, /#(?:000|000000|0[0-9a-f]{5}|1[0-9a-f]{5})\b/i);
  assert.match(calendarStyles, /status-paid/);
  assert.match(calendarStyles, /status-unpaid/);
  assert.match(calendarStyles, /var\(--app-danger/);
  assert.match(calendarStyles, /var\(--app-warning/);
  assert.match(calendarStyles, /\.pitch-owner-calendar__slot--reserved-paid[\s\S]*?--app-danger/);
  assert.match(
    calendarStyles,
    /\.pitch-owner-calendar__slot--reserved-unpaid[\s\S]*?--app-warning/,
  );
  assert.match(calendarStyles, /\.pitch-owner-calendar__slot--blocked[\s\S]*?--app-text-secondary/);
  assert.match(theme, /:root\[data-theme="light"\][\s\S]*?--app-positive:\s*#15803d/);
  assert.match(
    theme,
    /:root\[data-appearance="system"\]\[data-theme="dark"\][\s\S]*?--app-positive:\s*#a3e635/,
  );
  assert.match(theme, /--app-warning:\s*#c2410c/);
  assert.match(theme, /--app-danger:\s*#dc2626/);
  assert.match(theme, /--app-warning:\s*#ff913d/);
  assert.match(theme, /--app-danger:\s*#ff6b61/);
});
