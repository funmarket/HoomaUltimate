import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { JSDOM } from "jsdom";
import React from "react";
import { backFallback } from "../apps/web/src/app/shell/back-navigation";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
for (const key of ["window", "document", "HTMLElement", "Element", "Node", "navigator"]) {
  Object.defineProperty(globalThis, key, {
    value: dom.window[key as keyof typeof dom.window],
    configurable: true,
    writable: true,
  });
}
Object.defineProperty(globalThis, "React", { value: React, configurable: true });
const { cleanup, render } = await import("@testing-library/react");
const { HoomaBottomNav } = await import("../packages/ui/src/navigation/HoomaBottomNav.tsx");

test("each address selects one tab at most, and Arena is its own", () => {
  for (const [pathname, selected] of [
    ["/", "/"],
    ["/play", "/play"],
    ["/arena", "/arena"],
    ["/arena/training", "/arena"],
    ["/athletes", "/athletes"],
    ["/athletes/gear-up", "/athletes"],
    ["/watch", "/watch"],
    ["/hooma", null],
    ["/arenas", null],
  ] as const) {
    render(React.createElement(HoomaBottomNav, { pathname, onNavigate() {} }));
    assert.deepEqual(
      [...document.querySelectorAll('[aria-current="page"]')].map((a) => a.getAttribute("href")),
      selected ? [selected] : [],
      pathname,
    );
    cleanup();
  }
});

test("Back without history leads Home from the primary pages Arena and THE HOOD", () => {
  assert.equal(backFallback("/arena", ""), "/");
  assert.equal(backFallback("/hooma", ""), "/");
  assert.equal(backFallback("/arena/training", ""), "/arena");
});

test("the Arena helmet is shipped with the offline frame", () => {
  assert.ok(existsSync("apps/web/public/navigation/arena.svg"));
  const offline = readFileSync("apps/web/offline/offline-build.ts", "utf8");
  assert.match(offline, /"\/navigation\/arena\.svg"/);
  assert.doesNotMatch(offline, /hoomab\.svg/);
});

test("in Arabic, the five bottom labels keep their order and contain no Latin words except brand names", async () => {
  const { changeInterfaceLanguage } = await import("../packages/ui/src/i18n/instance.js");
  const brandNames = new Set(["HOOMA", "Whistle", "Telegram", "Arena"]);

  try {
    await changeInterfaceLanguage("en", { explicit: false });
    render(React.createElement(HoomaBottomNav, { pathname: "/", onNavigate() {} }));
    const enLabels = [...document.querySelectorAll(".hooma-bottom-nav__label")].map(
      (node) => node.textContent,
    );
    assert.deepEqual(enLabels, ["Home", "Play", "Arena", "Athletes", "Watch"]);
    cleanup();

    await changeInterfaceLanguage("ar", { explicit: false });
    render(React.createElement(HoomaBottomNav, { pathname: "/", onNavigate() {} }));
    const arLinks = [...document.querySelectorAll(".hooma-bottom-nav a")];
    assert.deepEqual(
      arLinks.map((a) => a.getAttribute("href")),
      ["/", "/play", "/arena", "/athletes", "/watch"],
      "Arabic bottom bar keeps the exact same tab order",
    );
    const arLabels = [...document.querySelectorAll(".hooma-bottom-nav__label")].map(
      (node) => node.textContent?.trim() ?? "",
    );
    assert.equal(arLabels.length, 5);
    for (const label of arLabels) {
      assert.ok(label.length > 0);
      const latinWords = label.match(/[A-Za-z]+/g) ?? [];
      const nonBrand = latinWords.filter((word) => !brandNames.has(word));
      assert.deepEqual(
        nonBrand,
        [],
        `Arabic bottom bar label "${label}" contains non-brand Latin words: ${nonBrand.join(", ")}`,
      );
      assert.match(label, /[\u0600-\u06FF]/, `Arabic bottom bar label "${label}" must be Arabic`);
    }
  } finally {
    cleanup();
    await changeInterfaceLanguage("en", { explicit: false });
  }
});
