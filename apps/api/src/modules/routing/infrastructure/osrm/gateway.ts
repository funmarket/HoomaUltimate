import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { calculateDrivingRoute } from "../../application/calculate-driving-route.js";
import type { RoutingProvider } from "../../application/routing-provider.js";

const bodyLimit = 8192;
const concurrencyLimit = 8;

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

function send(response: ServerResponse, status: number, body: unknown) {
  if (response.destroyed) return;
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(body));
}

function readBody(request: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    const expired = setTimeout(() => fail(), 3000);
    function fail() {
      cleanup();
      request.resume();
      reject(new Error("INVALID_REQUEST"));
    }
    function data(chunk: Buffer) {
      size += chunk.length;
      if (size > bodyLimit) fail();
      else parts.push(chunk);
    }
    function end() {
      cleanup();
      try {
        resolve(JSON.parse(Buffer.concat(parts).toString("utf8")));
      } catch {
        reject(new Error("INVALID_REQUEST"));
      }
    }
    function cleanup() {
      clearTimeout(expired);
      request.off("data", data).off("end", end).off("aborted", fail);
    }
    request.on("data", data).once("end", end).once("aborted", fail);
  });
}

export function createOsrmGateway(
  provider: RoutingProvider,
  isReady: () => boolean,
  token: string,
) {
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new Error("INVALID_SERVICE_CREDENTIAL");
  const expected = digest(`Bearer ${token}`);
  let inFlight = 0;
  const server = createServer(
    { requestTimeout: 6000, headersTimeout: 3000, keepAliveTimeout: 2000 },
    (req, res) => {
      req.on("error", () => {});
      void handle(req, res).catch(() => send(res, 503, { ok: false, reason: "UNAVAILABLE" }));
    },
  );
  server.on("clientError", (_error, socket) => socket.destroy());
  return server;

  async function handle(req: IncomingMessage, res: ServerResponse) {
    if (!timingSafeEqual(digest(req.headers.authorization ?? ""), expected)) {
      send(res, 401, { ok: false, reason: "UNAUTHORIZED" });
      return;
    }
    if (req.method === "GET" && (req.url === "/health" || req.url === "/ready")) {
      const ready = isReady();
      send(res, ready ? 200 : 503, { ok: ready });
      return;
    }
    if (req.method !== "POST" || req.url !== "/route") {
      send(res, 404, { ok: false, reason: "NOT_FOUND" });
      return;
    }
    if (!isReady()) {
      send(res, 503, { ok: false, reason: "UNAVAILABLE" });
      return;
    }
    if (inFlight >= concurrencyLimit) {
      send(res, 429, { ok: false, reason: "RATE_LIMITED" });
      return;
    }
    if (req.headers["content-type"] !== "application/json") {
      send(res, 415, { ok: false, reason: "INVALID_REQUEST" });
      return;
    }
    inFlight++;
    const cancel = new AbortController();
    const closed = () => cancel.abort();
    res.once("close", closed);
    try {
      const body = await readBody(req).catch(() => null);
      const result = await calculateDrivingRoute(provider, body, {
        timeoutMs: 5000,
        signal: cancel.signal,
      });
      const status =
        result.ok || result.reason === "NO_ROUTE"
          ? 200
          : result.reason === "INVALID_REQUEST"
            ? 400
            : result.reason === "RATE_LIMITED"
              ? 429
              : result.reason === "TIMEOUT"
                ? 504
                : 503;
      send(res, status, result);
    } finally {
      res.off("close", closed);
      inFlight--;
    }
  }
}
