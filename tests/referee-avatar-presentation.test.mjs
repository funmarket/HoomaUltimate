import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");

for (const [name, component, stylesheet, selector, avatarSize] of [
  [
    "Play referee directory",
    "packages/frontend/src/events/RefereeDirectory.tsx",
    "packages/frontend/src/events/play.css",
    ".play-referee-directory__profile",
    "48px",
  ],
  [
    "Profile referee card",
    "apps/web/src/profile/passport/PassportReferee.tsx",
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
    const grid = `grid-template-columns: ${avatarSize} minmax(0, 1fr);`;
    assert.ok(card.includes(grid), grid);
    assert.match(card, /min-width: 0;/);
    assert.match(card, /overflow: hidden;/);
    assert.match(card, /overflow-wrap: anywhere;/);

    const fallback = `${selector} > span`;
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
  });
}

test("Referees keep the public identity and actions separate inside the taller banner", async () => {
  const [source, css] = await Promise.all([
    read("packages/frontend/src/events/RefereeDirectory.tsx"),
    read("packages/frontend/src/events/play.css"),
  ]);
  assert.match(css, /\.play-referee-directory__card \{[^}]*min-block-size: 190px/);
  assert.doesNotMatch(source, /Listed referee|__status/);
  assert.match(source, /<\/a>\s*\{referee.username === ownUsername/);
  assert.match(source, /href="\/referee\/center\/desk"/);
  assert.ok(source.includes("href={refereeHireHref(referee.username)}"));
});

test("Play people selection and in-card referee actions use the approved touch treatments", async () => {
  const [play, directory, styles] = await Promise.all([
    read("packages/frontend/src/events/PlayPage.tsx"),
    read("packages/frontend/src/events/RefereeDirectory.tsx"),
    read("packages/frontend/src/events/play.css"),
  ]);
  assert.match(play, /className="play-people-tabs" role="group"/);
  assert.equal(
    (play.match(/className="hooma-touch-action hooma-touch-action--selection"/g) ?? []).length,
    2,
  );
  assert.match(styles, /\.play-people-tabs \{[^}]*border-block-end:/);
  assert.equal(
    (directory.match(/hooma-touch-action--metallic play-referee-directory__action/g) ?? []).length,
    2,
  );
  assert.doesNotMatch(directory, /hooma-outline-control--matchday/);
});
