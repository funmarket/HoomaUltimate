import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");

for (const [name, component, stylesheet, selector, avatarSize, statusSelector] of [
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

test("Play referee directory uses the bounded Players card artwork and portrait", async () => {
  const [directory, css] = await Promise.all([
    read("packages/frontend/src/events/RefereeDirectory.tsx"),
    read("packages/frontend/src/events/play-player-listing.css"),
  ]);
  assert.match(directory, /<article className="play-player-card"/);
  assert.match(
    directory,
    /<span className="play-player-card__portrait" aria-hidden="true">\s*<UserAvatar\b/,
  );
  assert.match(directory, /<strong dir="auto">/);
  assert.match(directory, /<bdi dir="ltr">/);
  assert.match(
    css,
    /\.play-player-card__profile-link \{[^}]*grid-template-columns: clamp\(76px, 22vw, 92px\) minmax\(0, 1fr\)/,
  );
  assert.match(css, /\.play-player-card__portrait \{[^}]*aspect-ratio: 1;[^}]*overflow: hidden;/);
  assert.match(
    css,
    /\.play-player-card__portrait img \{[^}]*width: 100%;[^}]*height: 100%;[^}]*object-fit: cover;/,
  );
  assert.match(css, /\.play-player-card__identity small \{[^}]*overflow-wrap: anywhere;/);
  assert.match(css, /a\.play-player-card__action \{[^}]*min-height: 48px;/);
});
