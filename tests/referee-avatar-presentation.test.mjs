import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

for (const [name, component, stylesheet, selector] of [
  [
    "Play referee directory",
    "packages/frontend/src/events/RefereeDirectory.tsx",
    "packages/frontend/src/events/play.css",
    ".play-referee-directory__card",
  ],
  [
    "Profile referee card",
    "apps/web/src/profile/ProfilePage.tsx",
    "apps/web/src/profile/profile.css",
    ".referee-profile-card__identity",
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
    assert.match(card, /grid-template-columns: 3rem minmax\(0, 1fr\);/);
    assert.match(card, /min-width: 0;/);
    assert.match(card, /overflow: hidden;/);
    assert.match(card, /overflow-wrap: anywhere;/);

    const image = rule(`${selector} > img,\n${selector} > span`);
    for (const declaration of [
      "display: block;",
      "width: 3rem;",
      "height: 3rem;",
      "min-width: 3rem;",
      "max-width: 3rem;",
      "border-radius: 50%;",
      "object-fit: cover;",
      "flex-shrink: 0;",
    ]) {
      assert.ok(image.includes(`  ${declaration}`), declaration);
    }
    const text = rule(`${selector} > div`);
    assert.match(text, /min-width: 0;/);
    assert.match(text, /overflow: hidden;/);
  });
}
