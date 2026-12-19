import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const board = readFileSync("packages/frontend/src/whistle/HoomaWhistleBoard.tsx", "utf8");
const composer = readFileSync("packages/frontend/src/whistle/WhistleComposer.tsx", "utf8");
const action = readFileSync("packages/frontend/src/whistle/WhistleAction.tsx", "utf8");
const room = readFileSync("packages/frontend/src/whistle/WhistleRoom.tsx", "utf8");
const css = readFileSync("packages/frontend/src/whistle/whistle.css", "utf8");
const profile = readFileSync("apps/web/src/profile/UserWhistlePanel.tsx", "utf8");
const gamer = readFileSync("packages/frontend/src/gamers/GamerWhistlePanel.tsx", "utf8");

test("Community, Event, Athletes, and Ride share the canonical Whistle action", () => {
  assert.match(board, /<WhistleComposer[\s\S]*remaining=\{feed\.remainingToday\}/);
  assert.match(composer, /import \{ WhistleAction \} from "\.\/WhistleAction"/);
  assert.match(
    composer,
    /<WhistleAction[\s\S]*trailing=\{dailyLimit === undefined \? undefined : `\$\{remaining\}\/\$\{dailyLimit\}`\}/,
  );
  for (const context of ["COMMUNITY", "EVENT", "ATHLETES", "RIDE"]) {
    assert.match(board, new RegExp(`contextType=\\"${context}\\"`));
  }
});

test("Direct user and Gamer direct Whistle reuse the same canonical action", () => {
  assert.match(profile, /WhistleDisclosure/);
  assert.match(profile, /label=\{compact \? "Whistle" : "Open Whistle"\}/);
  for (const source of [profile, gamer]) {
    assert.match(source, /<WhistleComposer[\s\S]*remaining=\{feed\.remainingToday\}/);
  }
  assert.doesNotMatch(gamer, /<WhistleAction/);
});

function declarations(selector) {
  const escaped = selector.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&");
  const block = css.match(new RegExp(`^${escaped}\\s*\\{([^}]*)\\}`, "m"))?.[1];
  assert.ok(block, `missing Whistle CSS selector: ${selector}`);
  return block;
}

test("Whistle actions use one transparent outlined control with paired appearance roles", () => {
  assert.match(action, /className=\{`whistle-action/);
  assert.match(action, /whistle-action__signal/);
  const base = declarations(".whistle-action.whistle-action");
  assert.match(base, /min-height: 46px/);
  assert.match(base, /border: 1px solid var\(--hooma-palette-accent\)/);
  assert.match(base, /border-radius: 999px/);
  assert.match(base, /background: transparent/);
  assert.match(base, /color: var\(--hooma-palette-text\)/);
  assert.match(declarations(".whistle-action__label"), /color: inherit/);
  assert.match(declarations(".whistle-action__trailing"), /color: inherit/);
  assert.match(declarations(".whistle-action__label"), /text-transform: uppercase/);

  const disabled = declarations(".whistle-action.whistle-action:disabled");
  assert.match(disabled, /background: var\(--hooma-palette-raised\)/);
  assert.match(disabled, /color: var\(--hooma-palette-muted\)/);
  assert.doesNotMatch(disabled, /opacity/);
  assert.match(css, /outline: 2px solid var\(--hooma-palette-focus\)/);
});

test("Whistle rooms and fields consume the shared palette without scheme switches", () => {
  assert.doesNotMatch(css, /data-theme|data-appearance|--hooma-paper-/);
  const boardStyle = declarations(".panel.hooma-whistle-board");
  assert.match(boardStyle, /background: var\(--hooma-palette-surface\)/);
  assert.match(boardStyle, /color: var\(--hooma-palette-text\)/);
  const field = declarations(".whistle-input-row input");
  assert.match(field, /border: 1px solid var\(--hooma-field-outline\)/);
  assert.match(field, /background: var\(--hooma-palette-surface\)/);
  assert.match(field, /color: var\(--hooma-field-ink\)/);
  assert.match(
    declarations(".whistle-message .whistle-message__body"),
    /color: var\(--hooma-palette-text\)/,
  );
  assert.match(declarations(".whistle-room-state"), /color: var\(--hooma-palette-muted\)/);
});

test("all Whistle conversations use one compact scrollable room instead of message cards", () => {
  assert.match(board, /<WhistleRoom/);
  assert.match(profile, /<WhistleRoom/);
  assert.match(gamer, /<WhistleRoom/);
  assert.match(room, /className="whistle-message"/);
  assert.match(room, /role="log"/);
  assert.match(room, /↓ Latest/);
  assert.doesNotMatch(board, /whistle-card/);
  assert.match(css, /\.whistle-room \{/);
  assert.match(css, /overflow-y: auto/);
  assert.match(css, /height: clamp\(340px, 52vh, 470px\)/);
  assert.match(css, /\.whistle-message \{/);
  assert.doesNotMatch(css, /\.whistle-card \{/);
});

test("Whistle actions reuse the approved classic icon geometry used by the shell", () => {
  const icons = readFileSync("packages/ui/src/account/account-menu-icons.tsx", "utf8");
  assert.match(action, /<AccountMenuWhistleIcon \/>/);
  assert.doesNotMatch(action, /<svg/);
  assert.match(icons, /d="M3 6h12a7 7 0 1 1-6\.3 10H3v-4l5-2H3Z"/);
  assert.match(icons, /<circle cx="15" cy="13" r="2\.5" \/>/);
});

test("direct Whistle owns a padded composer below independently scrolling history", () => {
  assert.match(profile, /<WhistleRoom[\s\S]*<WhistleComposer/);
  assert.match(composer, /whistle-composer whistle-composer--\$\{variant\}/);
  const conversation = declarations(".profile-whistle");
  assert.match(conversation, /display: grid/);
  assert.match(conversation, /gap: 12px/);
  assert.match(declarations(".whistle-composer--direct"), /padding: 10px/);
  assert.match(declarations(".whistle-composer__actions .whistle-action"), /min-height: 48px/);
});

test("compact Whistle footer does not inherit artwork ink on a theme surface", () => {
  const userCard = readFileSync("apps/web/src/profile/user-card.css", "utf8");
  assert.match(declarations(".whistle-composer"), /color: var\(--hooma-palette-text\)/);
  assert.match(declarations(".whistle-composer small"), /color: var\(--hooma-palette-muted\)/);
  assert.doesNotMatch(
    userCard.match(/\.user-card__actions \.whistle-composer--compact small\s*\{[^}]*\}/)?.[0] ?? "",
    /color:|opacity:/,
  );
});
