import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { matchPath } from "react-router-dom";
import { backFallback, backTarget } from "../apps/web/src/app/shell/back-navigation.js";

test("the shared banner and shell have no automatic Back slot or layout rules", () => {
  const shell = readFileSync("apps/web/src/app/shell/HoomaShell.tsx", "utf8");
  const banner = readFileSync("packages/frontend/src/page-banner/PageBanner.tsx", "utf8");
  const controls = readFileSync("packages/ui/src/appearance/controls.css", "utf8");
  assert.doesNotMatch(shell, /HoomaBackButton|PageBannerBackSlot|showShellBack|hooma-shell-back/);
  assert.doesNotMatch(banner, /PageBannerBackSlot|backSlot/);
  assert.doesNotMatch(controls, /hooma-shell-back/);
});

test("every registered non-home route has a real in-app fallback", () => {
  const source = readFileSync("apps/web/src/app/router/HoomaRouter.tsx", "utf8");
  const routes = [...source.matchAll(/\bpath="([^"]+)"/g)].map((match) => match[1]!);
  routes.push("/profile/driver-card/register");
  for (const route of routes.filter((route) => route !== "*" && route !== "/")) {
    const path = route.replace(/:[^/]+/g, "example").replace(/\*/g, "example");
    const target = backFallback(path, "");
    assert.notEqual(target, path, route);
    assert(
      routes.some((pattern) => pattern !== "*" && matchPath(pattern, target.split("?")[0]!)),
      `${route} -> ${target}`,
    );
  }
});

test("history is preferred; direct entries return to a valid owning route", () => {
  assert.deepEqual(backTarget("/events/abc/formation", "", {}, 4), { kind: "history" });
  assert.deepEqual(backTarget("/events/abc/formation", "", {}, 0), {
    kind: "replace",
    href: "/events/abc",
  });
  assert.deepEqual(backTarget("/rides/offers/abc/edit", "", {}, undefined), {
    kind: "replace",
    href: "/rides/offers/abc",
  });
  assert.deepEqual(backTarget("/pitch/manage", "?placeId=abc&section=calendar", {}, 4), {
    kind: "replace",
    href: "/pitch/manage?placeId=abc",
  });
  assert.deepEqual(
    backTarget(
      "/pitch/manage",
      "?placeId=abc&section=calendar",
      { pitchManageFromDashboard: true },
      4,
    ),
    { kind: "history" },
  );
  assert.deepEqual(backTarget("/profile", "?edit=1", {}, 4), { kind: "replace", href: "/profile" });
  assert.deepEqual(
    backTarget(
      "/events/new",
      "",
      {},
      0,
      "https://hooma.test/hooma/a?tab=now",
      "https://hooma.test",
    ),
    { kind: "replace", href: "/hooma/a?tab=now" },
  );
  assert.deepEqual(
    backTarget("/events/new", "", {}, 0, "https://outside.test/", "https://hooma.test"),
    { kind: "replace", href: "/play" },
  );
});
