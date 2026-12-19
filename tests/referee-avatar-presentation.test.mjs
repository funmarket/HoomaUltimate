import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");

for (const [name, component, stylesheet, selector, avatarSize, statusSelector] of [
  [
    "Play referee directory",
    "packages/frontend/src/events/RefereeDirectory.tsx",
    "packages/frontend/src/events/play.css",
    ".play-referee-directory__card",
    "48px",
    ".play-referee-directory__status",
  ],
  [
    "Profile referee card",
    "apps/web/src/profile/ProfilePage.tsx",
    "apps/web/src/profile/profile.css",
    ".referee-profile-card__identity",
    "3rem",
  ],
]) {
  test(`${name} keeps avatar and identity inside its grid`, async () => {
    const [source, css, avatar] = await Promise.all([
      read(component),
      read(stylesheet),
      read("packages/ui/src/media/UserAvatar.tsx"),
    ]);
    assert.ok(source.includes(selector.slice(1)));
    assert.match(source, /<UserAvatar\b/);
    assert.match(avatar, /<img src=\{src\}/);
    const rule = (start) => {
      const index = css.indexOf(start + " {");
      assert.notEqual(index, -1, start);
      return css.slice(index, css.indexOf("}", index));
    };
    const card = rule(selector);
    const grid = `grid-template-columns: ${avatarSize} minmax(0, 1fr)${statusSelector ? " auto" : ""};`;
    assert.ok(card.includes(grid), grid);
    assert.match(card, /min-width: 0;/);
    assert.match(card, /overflow: hidden;/);
    assert.match(card, /overflow-wrap: anywhere;/);

    const fallback = `${selector} > span${statusSelector ? `:not(${statusSelector})` : ""}`;
    const image = rule(`${selector} > img,\n${fallback}`);
    for (const declaration of [
      "display: block;",
      `width: ${avatarSize};`,
      `height: ${avatarSize};`,
      `min-width: ${avatarSize};`,
      `max-width: ${avatarSize};`,
      "border-radius: 50%;",
      "object-fit: cover;",
      "flex-shrink: 0;",
    ]) {
      assert.ok(image.includes(`  ${declaration}`), declaration);
    }
    const text = rule(`${selector} > div`);
    assert.match(text, /min-width: 0;/);
    assert.match(text, /overflow: hidden;/);
    if (statusSelector) {
      assert.ok(source.includes(statusSelector.slice(1)));
      assert.match(rule(statusSelector), /max-inline-size: 6\.5rem;/);
      assert.match(card, /min-height: 48px;/);
    }
  });
}
