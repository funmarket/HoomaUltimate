import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const room = readFileSync("packages/frontend/src/whistle/WhistleRoom.tsx", "utf8");
const board = readFileSync("packages/frontend/src/whistle/HoomaWhistleBoard.tsx", "utf8");
const userDirect = readFileSync("apps/web/src/profile/UserWhistlePanel.tsx", "utf8");
const controller = readFileSync("packages/frontend/src/whistle/useWhistleConversation.ts", "utf8");
const history = readFileSync("packages/frontend/src/whistle/history.ts", "utf8");
const whistleCss = readFileSync("packages/frontend/src/whistle/whistle.css", "utf8");

test("shared Whistle room owns older-history access and canonical author profile navigation", () => {
  assert.match(room, /hasOlder/);
  assert.match(room, /↑ Load older/);
  assert.match(room, /loadingOlder/);
  assert.match(room, /href=\{`\/profile\/\$\{encodeURIComponent\(presentation\.username\)\}`\}/);
  assert.match(room, /useLayoutEffect/);
  assert.match(room, /room\.scrollTop \+= room\.scrollHeight - previousScrollHeightRef\.current/);
});

test("shared Whistle scroll container keeps oldest loaded history reachable", () => {
  assert.match(whistleCss, /\.whistle-room\s*\{[\s\S]*align-content:\s*safe end;/);
  assert.doesNotMatch(whistleCss, /align-content:\s*end;/);
  assert.match(whistleCss, /scrollbar-color:\s*transparent transparent;/);
  assert.match(
    whistleCss,
    /\.whistle-room::\-webkit-scrollbar-thumb\s*\{[\s\S]*background:\s*transparent;/,
  );
});

test("Community/Event/Athletes/Ride and direct Whistle surfaces expose the shared older-history control", () => {
  for (const source of [board, userDirect]) {
    assert.match(source, /hasOlder=\{Boolean\(feed\.nextCursor\)\}/);
    assert.match(source, /onLoadOlder=\{\(\) => void loadOlder\(\)\}/);
    assert.match(source, /useWhistleConversation/);
  }
  assert.match(controller, /mergeOlderWhistlePage\(previous, next\)/);
});

test("client history expires individual messages independently of quota reset", () => {
  assert.doesNotMatch(history, /crossedUtcReset/);
  assert.match(history, /Date.parse\(item.expiresAt\) > now/);
  assert.match(controller, /feed.items.map\(\(item\) => item.expiresAt\)/);
});

test("writable Whistle surfaces render message history before the composer", () => {
  const surfaces = {
    "shared context board": board,
    "direct profile conversation": userDirect,
    "notification conversation": readFileSync(
      "apps/web/src/notifications/NotificationWhistleRoom.tsx",
      "utf8",
    ),
    "My Whistle Board conversation": readFileSync(
      "apps/web/src/whistle/MyWhistleBoardPage.tsx",
      "utf8",
    ),
  };
  for (const [name, source] of Object.entries(surfaces)) {
    const roomIndex = source.indexOf("<WhistleRoom");
    const composerIndex = source.indexOf("<WhistleComposer");
    assert.ok(roomIndex >= 0 && composerIndex > roomIndex, name);
  }
});

test("Whistle board labels the Athletes group context as Squads without changing its category", async () => {
  const source = readFileSync("apps/web/src/whistle/MyWhistleBoardPage.tsx", "utf8");
  assert.match(source, /athletes: "Squads"/);
  assert.match(source, /t\(kind, categories\[kind\]\)/);
  assert.match(source, /t\(row.category, categories\[row.category\]\)/);
  for (const [language, label] of Object.entries({
    en: "Squads",
    ar: "مجموعات التدريب",
    fr: "Groupes d’entraînement",
    de: "Trainingsgruppen",
    it: "Gruppi di allenamento",
    es: "Grupos de entrenamiento",
    "pt-BR": "Grupos de treino",
  })) {
    const catalog = await import(`../packages/ui/src/i18n/catalogs/${language}/inbox.ts`);
    assert.equal(catalog.default.athletes, label);
  }
});
