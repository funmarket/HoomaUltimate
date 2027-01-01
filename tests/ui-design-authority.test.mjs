import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

function text(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("UI governance gives approved feature references precedence over the Create Match default", () => {
  const agents = text("AGENTS.md");
  const requirements = text("requirements.md");
  const plan = text("docs/LIVING_BUILD_PLAN.md");
  const navigation = text("README.md");
  assert.match(agents, /\*\*Design authority first\.\*\*/);
  assert.match(agents, /Reuse visual components only if they match that reference/);
  assert.match(agents, /Global default when there is no specific approved design/);
  assert.match(requirements, /Default for new controls without a specific approved design/);
  assert.match(plan, /default phone-first standard only when no feature-specific design exists/);
  assert.match(navigation, /exact owner-approved feature reference first/);
  assert.match(navigation, /Where no feature-specific reference exists, Play/);
  assert.match(
    navigation,
    /\[CreatePlayGame\]\(packages\/frontend\/src\/events\/CreatePlayGame\.tsx\)/,
  );
  assert.match(navigation, /each distinct affected screen and transition/);
  for (const path of [
    "packages/frontend/src/events/CreateEventPage.tsx",
    "packages/frontend/src/events/CreatePlayGame.tsx",
    "packages/frontend/src/events/PlayStepFlow.tsx",
    "packages/frontend/src/events/play-steps.css",
    "packages/frontend/src/events/PlayVenuePicker.tsx",
  ]) {
    assert.ok(agents.includes(path), `${path} must be linked from the design authority`);
    assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), `${path} must exist`);
  }
});

test("UI acceptance explicitly covers secondary screens, roles and return paths", () => {
  for (const file of ["AGENTS.md", "requirements.md", "docs/LIVING_BUILD_PLAN.md"]) {
    const source = text(file);
    assert.match(source, /each distinct affected screen and transition/i, file);
    assert.match(source, /secondary screens/i, file);
    assert.match(source, /submenu/i, file);
    assert.match(source, /owner/i, file);
    assert.match(source, /Back/i, file);
    assert.doesNotMatch(
      source,
      /verify one actual rendered journey|compares one real rendered flow/i,
      file,
    );
  }
});
