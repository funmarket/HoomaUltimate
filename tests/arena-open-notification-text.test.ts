import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NotificationCard } from "../apps/web/src/notifications/NotificationCard";

(globalThis as { React?: typeof React }).React = React;

const card = (type: string) =>
  renderToStaticMarkup(
    React.createElement(NotificationCard, {
      item: {
        id: "n1",
        type,
        readAt: null,
        createdAt: "2030-01-01T00:00:00.000Z",
        expiresAt: null,
        actionHref: "/arena/open/o1",
      } as never,
      recovery: undefined,
      telegramRuntime: false,
      recoveryResolved: false,
      onActivate: () => undefined,
      t: (_key: string, words: string) => words,
    }),
  );

for (const [type, title, detail] of [
  ["ARENA_OPEN_TAKEN", "Someone wants your challenge", "Open it and choose who you fight."],
  ["ARENA_OPEN_CHOSEN", "You were chosen", "The challenge is on. Open it to see the terms."],
] as const)
  test(`${type} says what happened and opens the challenge`, () => {
    const html = card(type);
    assert.ok(html.includes(title), html);
    assert.ok(html.includes(detail), html);
    // The whole card is the way in; the chevron says it leads somewhere.
    assert.ok(html.includes("hooma-notification-chevron"), html);
    assert.ok(!html.includes("whistle"), html);
  });
