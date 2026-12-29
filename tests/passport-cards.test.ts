import assert from "node:assert/strict";
import test from "node:test";
import { passportCards } from "../apps/web/src/profile/passport/passport-cards.js";

const ids = (cards: ReturnType<typeof passportCards>) => cards.map((card) => card.id);

test("the owner shortcut rail keeps Edit Profile", () => {
  const cards = passportCards({ owner: true, username: "sami", refereeHireAvailable: false });
  assert.deepEqual(cards, [{ id: "edit", href: "/profile?edit=1" }]);
});

test("a visitor sees only cards that open for them, and never Edit Profile", () => {
  assert.deepEqual(
    ids(passportCards({ owner: false, username: "sami", refereeHireAvailable: false })),
    ["player"],
  );
  const referee = passportCards({ owner: false, username: "sami", refereeHireAvailable: true });
  assert.deepEqual(ids(referee), ["player", "referee"]);
  assert.equal(referee[1]!.href, "/referee/center/desk?hireReferee=sami");
});
