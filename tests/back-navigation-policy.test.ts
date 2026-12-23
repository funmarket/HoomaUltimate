import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { matchPath } from "react-router-dom";
import {
  backFallback,
  backTarget,
  showShellBack,
} from "../apps/web/src/app/shell/back-navigation.js";

test("only the five primary destinations and Telegram home omit the shell arrow", () => {
  for (const path of ["/", "/telegram", "/play", "/watch", "/hooma", "/athletes"]) {
    assert.equal(showShellBack(path), false, path);
  }
  for (const path of [
    "/pitch",
    "/rides",
    "/teams",
    "/requests",
    "/places",
    "/events/game",
    "/profile",
    "/whistle",
    "/settings",
    "/hooma/id",
    "/athletes/id",
  ]) {
    assert.equal(showShellBack(path), true, path);
  }
  assert.equal(showShellBack("/profile"), true);
  assert.equal(showShellBack("/profile/driver-card/register"), true);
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
