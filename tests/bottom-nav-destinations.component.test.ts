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
