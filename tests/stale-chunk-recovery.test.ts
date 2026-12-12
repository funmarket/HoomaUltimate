import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  isStaleChunkError,
  reloadOnceForStaleChunk,
  type StaleChunkEnvironment,
} from "../packages/ui/src/lazy/lazy-with-reload.ts";

function environment(initial: Record<string, string> = {}, at = 1_000_000) {
  const values = new Map(Object.entries(initial));
  let reloads = 0;
  const env: StaleChunkEnvironment = {
    storage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
    },
    now: () => at,
    reload: () => void (reloads += 1),
  };
  return { env, reloads: () => reloads, values };
}

const chunkError = new TypeError(
  "Failed to fetch dynamically imported module: https://x/assets/ProfilePage-abc.js",
);

test("only a failed chunk import counts as a stale deploy", () => {
  assert.equal(isStaleChunkError(chunkError), true);
  assert.equal(
    isStaleChunkError(new Error("Expected a JavaScript module but the MIME type was text/html")),
    true,
  );
  assert.equal(isStaleChunkError(new Error("Cannot read properties of undefined")), false);
  assert.equal(isStaleChunkError("Failed to fetch dynamically imported module"), false);
});

test("a stale chunk reloads once; a repeat inside the window surfaces the error", () => {
  const first = environment();
  assert.equal(reloadOnceForStaleChunk(chunkError, first.env), true);
  assert.equal(first.reloads(), 1);

  const repeat = environment({ "hooma:stale-chunk-reload-at": "999000" });
  assert.equal(reloadOnceForStaleChunk(chunkError, repeat.env), false);
  assert.equal(repeat.reloads(), 0);

  const later = environment({ "hooma:stale-chunk-reload-at": "900000" });
  assert.equal(reloadOnceForStaleChunk(chunkError, later.env), true);
});

test("an unrelated error or an unusable storage never reloads", () => {
  const other = environment();
  assert.equal(reloadOnceForStaleChunk(new Error("boom"), other.env), false);
  assert.equal(other.reloads(), 0);
  const broken = environment();
  const env: StaleChunkEnvironment = {
    ...broken.env,
    storage: {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => undefined,
    },
  };
  assert.equal(reloadOnceForStaleChunk(chunkError, env), false);
});

test("the static host answers a missing build asset with 404, not index.html", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "hooma-static-"));
  await mkdir(path.join(root, "assets"));
  await writeFile(path.join(root, "index.html"), "<!doctype html><title>app</title>");
  await writeFile(path.join(root, "assets", "present-1.js"), "export {}");
  const port = 18000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ["scripts/serve-static.mjs", root], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await new Promise<void>((resolve, reject) => {
      child.once("error", reject);
      child.stdout.on("data", (chunk) => String(chunk).includes("listening") && resolve());
    });
    const get = (route: string) => fetch(`http://127.0.0.1:${port}${route}`);
    const missing = await get("/assets/ProfilePage-old.js");
    assert.equal(missing.status, 404);
    assert.doesNotMatch(missing.headers.get("content-type") ?? "", /html/);
    const present = await get("/assets/present-1.js");
    assert.equal(present.status, 200);
    assert.match(present.headers.get("content-type") ?? "", /javascript/);
    const route = await get("/profile");
    assert.equal(route.status, 200);
    assert.match(await route.text(), /<title>app<\/title>/);
  } finally {
    child.kill();
  }
});
