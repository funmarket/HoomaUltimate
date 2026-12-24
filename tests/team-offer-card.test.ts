import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TeamOfferCard } from "../packages/ui/dist/teams/TeamOfferCard.js";

test("a Team offer shows who asks, the optional message and the answer actions", () => {
  const withMessage = renderToStaticMarkup(
    createElement(
      TeamOfferCard,
      { teamName: "Raiders", badgeUrl: "/r.svg", message: "Left wing?" },
      createElement("button", { className: "primary" }, "Accept Spot"),
    ),
  );
  assert.match(withMessage, /Raiders wants you/);
  assert.match(withMessage, /“Left wing\?”/);
  assert.match(withMessage, /team-offer-card__actions/);
  assert.match(withMessage, /Accept Spot/);

  const bare = renderToStaticMarkup(createElement(TeamOfferCard, { teamName: "Hawks" }));
  assert.doesNotMatch(bare, /team-offer-card__message/);
  assert.doesNotMatch(bare, /team-offer-card__actions/);
  assert.match(bare, />HA</);
});
