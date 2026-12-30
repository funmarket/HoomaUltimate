import assert from "node:assert/strict";
import test from "node:test";
import { openArena } from "./helpers/arena-page";

test("Arena Team fixtures load the unofficial-result label in the active language", async () => {
  const { view, rtl } = await openArena(null, "/arena/challenges/teams", (url) => {
    if (url.includes("/teams/challenge-feed"))
      return {
        items: [
          {
            id: "challenge-1",
            kind: "challenge",
            gameId: "game-1",
            tournament: null,
            home: { id: "home", name: "Alpha FC" },
            away: { id: "away", name: "Beta FC" },
            format: "FIVE_V_FIVE",
            startsAt: "2026-12-20T18:00:00.000Z",
            status: "COMPLETED",
            score: null,
            unofficialScore: { home: 2, away: 1 },
            stream: null,
          },
        ],
        nextCursor: null,
      };
    return { items: [], nextCursor: null };
  });
  const i18n = await import("@hooma/ui/i18n");
  try {
    await rtl.act(async () => {
      await i18n.setInterfaceProduct(null);
      await i18n.changeInterfaceLanguage("ar", { explicit: false });
    });
    await view.findByText("نتيجة غير رسمية · لا تُحتسب في الإحصاءات", {}, { timeout: 5000 });
    assert.equal(view.queryByText("Unofficial result · Not counted in statistics"), null);
  } finally {
    rtl.cleanup();
    await i18n.changeInterfaceLanguage("en", { explicit: false });
  }
});
