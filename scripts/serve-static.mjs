import { createReadStream } from "node:fs";
import { access, stat } from "node:fs/promises";
import http, { createServer } from "node:http";
import https from "node:https";
import path from "node:path";
import { resolveWebApiOrigin } from "./runtime-config.mjs";
import {
  createCompressedFileCache,
  isCompressible,
  selectEncoding,
} from "./static-compression.mjs";

const requestedRoot = process.argv[2];
if (!requestedRoot) throw new Error("Usage: node scripts/serve-static.mjs <directory>");

const root = path.resolve(process.cwd(), requestedRoot);
const port = Number(process.env.PORT ?? 8080);
const apiOrigin = resolveWebApiOrigin(process.env);
const compressedFile = createCompressedFileCache();
const mime = new Map([
  [".css", "text/css; charset=utf-8"],
  [".gif", "image/gif"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".map", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml; charset=utf-8"],
  [".webp", "image/webp"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
]);

function isInsideRoot(candidate) {
  return candidate === root || candidate.startsWith(`${root}${path.sep}`);
}

async function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0] ?? "/");
  const candidate = path.resolve(root, `.${decoded}`);
  if (!isInsideRoot(candidate)) return path.join(root, "index.html");

  try {
    const info = await stat(candidate);
    if (info.isFile()) return candidate;
  } catch {
    // Not a file: fall through.
  }

  // A hashed build asset that no longer exists belongs to a previous deploy. Answering it with
  // index.html (HTML served as a module script) hides that from the client; report it as missing.
  if (decoded.startsWith("/assets/")) return null;

  // SPA fallback.
  return path.join(root, "index.html");
}

function cacheControlFor(file) {
  const extension = path.extname(file).toLowerCase();
  if (extension === ".html") return "no-cache";

  const relativePath = path.relative(root, file).split(path.sep).join("/");
  if (relativePath.startsWith("assets/")) {
    return "public, max-age=31536000, immutable";
  }

  // Browsers check every time; a CDN may answer that check itself for a day. Its copy is
  // also cleared by the Web service's "purge all on deploy" setting.
  return "public, max-age=0, s-maxage=86400, must-revalidate";
}

function proxyApi(request, response) {
  if (!apiOrigin) {
    response.statusCode = 503;
    response.end("HOOMA API origin is not configured");
    return;
  }

  const target = new URL(request.url ?? "/", apiOrigin);
  const client = target.protocol === "https:" ? https : http;
  const headers = { ...request.headers, host: target.host };
  const upstream = client.request(
    target,
    { method: request.method, headers },
    (upstreamResponse) => {
      response.statusCode = upstreamResponse.statusCode ?? 502;
      for (const [name, value] of Object.entries(upstreamResponse.headers)) {
        if (value !== undefined) response.setHeader(name, value);
      }
      upstreamResponse.pipe(response);
    },
  );

  upstream.on("error", (error) => {
    console.error("HOOMA API proxy failed", error);
    if (!response.headersSent) response.statusCode = 502;
    response.end("Bad Gateway");
  });

  request.pipe(upstream);
}

await access(path.join(root, "index.html"));

createServer(async (request, response) => {
  if ((request.url ?? "").startsWith("/api/")) {
    proxyApi(request, response);
    return;
  }

  try {
    const file = await resolveFile(request.url ?? "/");
    if (!file) {
      response.statusCode = 404;
      response.setHeader("Cache-Control", "no-store");
      response.end("Not Found");
      return;
    }
    const info = await stat(file);
    const extension = path.extname(file).toLowerCase();
    const etag = `W/\"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}\"`;

    response.setHeader("Content-Type", mime.get(extension) ?? "application/octet-stream");
    response.setHeader("Cache-Control", cacheControlFor(file));
    response.setHeader("ETag", etag);
    response.setHeader("Last-Modified", info.mtime.toUTCString());
    const compressible = isCompressible(file, info.size);
    if (compressible) response.setHeader("Vary", "Accept-Encoding");

    if (request.headers["if-none-match"] === etag) {
      response.statusCode = 304;
      response.end();
      return;
    }

    const encoding = compressible ? selectEncoding(request.headers["accept-encoding"]) : null;
    const compressed = encoding ? await compressedFile(file, etag, encoding) : null;
    if (encoding) response.setHeader("Content-Encoding", encoding);
    response.setHeader("Content-Length", String(compressed?.length ?? info.size));

    response.statusCode = 200;
    if (request.method === "HEAD") {
      response.end();
      return;
    }

    if (compressed) {
      response.end(compressed);
      return;
    }

    createReadStream(file).pipe(response);
  } catch {
    response.statusCode = 500;
    response.end("Internal Server Error");
  }
}).listen(port, "0.0.0.0", () => {
  console.log(`Static server listening on ${port}`);
});
