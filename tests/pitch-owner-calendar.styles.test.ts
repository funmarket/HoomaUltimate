import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("Pitch owner calendar uses shared light/dark colors and phone-size touch targets", async () => {
  const css = await readFile(
    new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url),
    "utf8",
  );
  const calendarStyles = css.slice(css.indexOf(".pitch-owner-calendar {"));
  assert.match(calendarStyles, /--app-surface/);
  assert.match(calendarStyles, /--app-text-secondary/);
  assert.match(calendarStyles, /--app-positive/);
  assert.match(calendarStyles, /@media \(max-width: 520px\)/);
  assert.match(calendarStyles, /\.pitch-calendar-button[\s\S]*?min-height: 48px/);
  assert.match(calendarStyles, /\.pitch-owner-calendar__day,[\s\S]*?min-height: 68px/);
  assert.match(calendarStyles, /\.pitch-owner-calendar__day,[\s\S]*?min-height: 56px/);
  assert.doesNotMatch(calendarStyles, /#(?:000|000000|0[0-9a-f]{5}|1[0-9a-f]{5})\b/i);
  assert.match(calendarStyles, /status-paid/);
  assert.match(calendarStyles, /status-unpaid/);
  assert.match(calendarStyles, /var\(--app-danger/);
  assert.match(calendarStyles, /var\(--app-warning/);
});
