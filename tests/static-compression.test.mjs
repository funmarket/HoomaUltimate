import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { brotliDecompressSync, gunzipSync } from "node:zlib";

const script = "export const rides = 'where to?';\n".repeat(400);
const picture = Buffer.alloc(4096, 7);
let root;
let child;
let port;

/** Raw request: fetch would decode the body and hide what was sent over the network. */
function get(route, { encoding, method = "GET", ...headers } = {}) {
  return new Promise((resolve, reject) => {
    http
      .request(
        {
          host: "127.0.0.1",
          port,
          path: route,
          method,
          headers: { ...(encoding ? { "accept-encoding": encoding } : {}), ...headers },
        },
        (response) => {
          const chunks = [];
          response.on("data", (chunk) => chunks.push(chunk));
          response.on("end", () =>
            resolve({
              status: response.statusCode,
              headers: response.headers,
              body: Buffer.concat(chunks),
            }),
          );
        },
      )
      .on("error", reject)
      .end();
  });
}

before(async () => {
  root = await mkdtemp(path.join(tmpdir(), "hooma-static-"));
  await mkdir(path.join(root, "assets"));
  await writeFile(path.join(root, "index.html"), "<!doctype html><title>app</title>");
  await writeFile(path.join(root, "assets", "main-1.js"), script);
  await writeFile(path.join(root, "assets", "photo-1.png"), picture);
  port = 19000 + Math.floor(Math.random() * 1000);
  child = spawn(process.execPath, ["scripts/serve-static.mjs", root], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.stdout.on("data", (chunk) => String(chunk).includes("listening") && resolve());
  });
});

after(async () => {
  child?.kill();
  await rm(root, { recursive: true, force: true });
});

test("the static server sends text files in the smallest encoding the browser accepts", async () => {
  const brotli = await get("/assets/main-1.js", { encoding: "gzip, deflate, br" });
  assert.equal(brotli.status, 200);
  assert.equal(brotli.headers["content-encoding"], "br");
  assert.equal(brotli.headers["content-length"], String(brotli.body.length));
  assert.ok(brotli.body.length < script.length / 10);
  assert.equal(brotliDecompressSync(brotli.body).toString(), script);
  assert.match(brotli.headers["cache-control"], /immutable/);

  const gzip = await get("/assets/main-1.js", { encoding: "gzip" });
  assert.equal(gzip.headers["content-encoding"], "gzip");
  assert.equal(gunzipSync(gzip.body).toString(), script);
});

test("a client that accepts no compression, or refuses one with q=0, gets a form it can read", async () => {
  const plain = await get("/assets/main-1.js");
  assert.equal(plain.headers["content-encoding"], undefined);
  assert.equal(plain.body.toString(), script);
  const refused = await get("/assets/main-1.js", { encoding: "br;q=0, gzip;q=0.5" });
  assert.equal(refused.headers["content-encoding"], "gzip");
});

test("shared caches keep each encoding apart", async () => {
  for (const encoding of [undefined, "br"]) {
    const response = await get("/assets/main-1.js", { encoding });
    assert.equal(response.headers.vary, "Accept-Encoding");
  }
});

test("pictures and tiny files are sent as they are", async () => {
  const image = await get("/assets/photo-1.png", { encoding: "br, gzip" });
  assert.equal(image.headers["content-encoding"], undefined);
  assert.deepEqual(image.body, picture);
  const page = await get("/", { encoding: "br, gzip" });
  assert.equal(page.headers["content-encoding"], undefined);
  assert.match(page.body.toString(), /<title>app<\/title>/);
});

test("HEAD and unchanged-file answers carry no body", async () => {
  const full = await get("/assets/main-1.js", { encoding: "br" });
  const head = await get("/assets/main-1.js", { encoding: "br", method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers["content-length"], full.headers["content-length"]);
  assert.equal(head.body.length, 0);
  const unchanged = await get("/assets/main-1.js", {
    encoding: "br",
    "if-none-match": full.headers.etag,
  });
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.body.length, 0);
});

test("a shared cache may hold public files while browsers still check for a newer one", async () => {
  const picturePath = path.join(root, "arena.svg");
  await writeFile(picturePath, "<svg/>");
  const icon = await get("/arena.svg");
  assert.equal(icon.headers["cache-control"], "public, max-age=0, s-maxage=86400, must-revalidate");
  const page = await get("/");
  assert.equal(page.headers["cache-control"], "no-cache");
  const built = await get("/assets/photo-1.png");
  assert.equal(built.headers["cache-control"], "public, max-age=31536000, immutable");
});
