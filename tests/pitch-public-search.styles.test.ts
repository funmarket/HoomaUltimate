import assert from "node:assert/strict";
import test from "node:test";
import { readPitchCss } from "./helpers/read-pitch-css.js";

test("public Pitch search uses global theme tokens and accessible mobile controls", async () => {
  const css = await readPitchCss(
    new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url),
  );
  const searchStart = css.indexOf(".pitch-availability-search,");
  const searchStyles = css.slice(searchStart, css.indexOf(".pitch-ticket {", searchStart));

  assert.match(searchStyles, /var\(--hooma-ui-surface-raised\)/);
  assert.match(searchStyles, /var\(--hooma-ui-text\)/);
  assert.match(searchStyles, /var\(--hooma-ui-outline\)/);
  assert.match(searchStyles, /var\(--hooma-ui-accent\)/);
  assert.match(searchStyles, /min-height:\s*var\(--hooma-ui-touch-target\)/);
  assert.match(searchStyles, /@media \(max-width:\s*760px\)/);
  assert.match(searchStyles, /@media \(max-width:\s*420px\)/);
  assert.doesNotMatch(searchStyles, /#[0-9a-f]{3,8}\b/i);
});
