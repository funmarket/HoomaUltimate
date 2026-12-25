import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";
import vm from "node:vm";
import { offlineFiles, offlinePage } from "../apps/web/offline/offline-build";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const origin = "https://hooma.test";
type Handler = (event: object) => void;
type Network = (path: string) => Response | Promise<Response>;

/** The phone: what it keeps, and the network it has right now. */
function phone() {
  const stores = new Map<string, Map<string, Response>>();
  const state = { network: (() => new Response("new")) as Network, asked: [] as string[] };
  const pathOf = (input: string | { url: string }) =>
    new URL(typeof input === "string" ? input : input.url, origin).pathname;
  const fetch = async (input: string | { url: string }) => {
    state.asked.push(pathOf(input));
    return state.network(pathOf(input));
  };
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        match: async (path: string) => store.get(path)?.clone(),
        put: async (path: string, response: Response) => void store.set(path, response),
        addAll: async (paths: string[]) => {
          for (const path of paths) {
            const response = await fetch(path);
            if (!response.ok) throw new TypeError(`${path} ${response.status}`);
            store.set(path, response);
          }
        },
      };
    },
  };
  function release(version: string, source = read("apps/web/offline/worker.js")) {
    const build = {
      version,
      page: `page ${version}`,
      files: [`/assets/main-${version}.js`, "/navigation/home.svg"],
    };
    const handlers = new Map<string, Handler>();
    const calls = { unregistered: false };
    vm.runInNewContext(`const BUILD = ${JSON.stringify(build)};\n${source}`, {
      caches,
      fetch,
      URL,
      Response: Object.assign(
        function (body: string, init: ResponseInit) {
          return new Response(body, init);
        },
        {
          redirect: (path: string, status: number) =>
            new Response(null, { status, headers: { location: path } }),
        },
      ),
      setTimeout,
      clearTimeout,
      self: {
        location: { origin },
        addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
        skipWaiting: async () => undefined,
        clients: { claim: async () => undefined },
        registration: { unregister: async () => (calls.unregistered = true) },
      },
    });
    const run = (type: string) => {
      let work: Promise<unknown> = Promise.resolve();
      handlers.get(type)?.({ waitUntil: (promise: Promise<unknown>) => (work = promise) });
      return work;
    };
    /** Undefined when the worker leaves the request to the browser. */
    const ask = (path: string, init: { mode?: string; method?: string } = {}) => {
      let answer: Promise<Response> | undefined;
      handlers.get("fetch")?.({
        request: { url: new URL(path, origin).href, mode: "cors", method: "GET", ...init },
        respondWith: (promise: Promise<Response>) => (answer = promise),
      });
      return answer;
    };
    return { ask, calls, install: () => run("install"), activate: () => run("activate") };
  }
  return { state, stores, release };
}
const gone: Network = () => Promise.reject(new TypeError("Failed to fetch"));
const visit = { mode: "navigate" };
async function kept(version = "1") {
  const mine = phone();
  const worker = mine.release(version);
  await worker.install();
  await worker.activate();
  mine.state.asked.length = 0;
  return { ...mine, worker };
}

test("Arena opens without a signal, and any other page leads there", async () => {
  const { state, worker } = await kept();
  assert.equal(await (await worker.ask("/arena/training?from=home", visit))!.text(), "new");
  state.network = gone;
  assert.equal(await (await worker.ask("/arena/training", visit))!.text(), "page 1");
  assert.equal(await (await worker.ask("/assets/main-1.js"))!.text(), "new");
  for (const path of ["/", "/play", "/arena", "/arena/challenges/c1"]) {
    const answer = (await worker.ask(path, visit))!;
    assert.deepEqual(
      [answer.status, answer.headers.get("location")],
      [302, "/arena/training"],
      path,
    );
  }
});

test("a signal too weak to open Arena counts as none; other pages wait for it", async (t) => {
  const { state, worker } = await kept();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let fail: (reason: Error) => void = () => undefined;
  state.network = () => new Promise((_resolve, reject) => (fail = reject));
  const arena = worker.ask("/arena/training", visit)!;
  let settled = false;
  void worker
    .ask("/play", visit)!
    .finally(() => (settled = true))
    .catch(() => undefined);
  const late = fail;
  t.mock.timers.tick(4000);
  assert.equal(await (await arena).text(), "page 1");
  assert.equal(settled, false);
  late(new Error("closed"));
  mock.timers.reset();
});

test("an exercise picture is kept once it was shown, and no other", async () => {
  const { state, worker } = await kept();
  const picture = "/training/woman-stand.webp";
  // The site answers a file it does not have with its page: that is not this picture.
  state.network = () => new Response("page", { headers: { "content-type": "text/html" } });
  assert.equal(await (await worker.ask(picture))!.text(), "page");
  state.network = () => new Response("new", { headers: { "content-type": "image/webp" } });
  assert.equal(await (await worker.ask(picture))!.text(), "new");
  state.network = gone;
  assert.equal(await (await worker.ask(picture))!.text(), "new");
  await assert.rejects(Promise.resolve(worker.ask("/training/man-stand.webp")));
});

test("answers from HOOMA's API, other sites and anything sent are never touched", async () => {
  const { stores, worker } = await kept();
  assert.equal(worker.ask("/api/v1/training/sets"), undefined);
  assert.equal(worker.ask("/api/public/v1/auth/session", visit), undefined);
  assert.equal(worker.ask("https://telegram.org/js/telegram-web-app.js"), undefined);
  assert.equal(worker.ask("/arena/training", { ...visit, method: "POST" }), undefined);
  assert.equal(worker.ask("/assets/other-page.js"), undefined);
  assert.deepEqual(
    [...stores.values()].flatMap((store) => [...store.keys()]),
    ["/assets/main-1.js", "/navigation/home.svg", "/index.html"],
  );
});

test("a new HOOMA replaces the kept one whole, or not at all", async () => {
  const { state, stores, worker, release } = await kept();
  const next = release("2");
  state.network = (path) => new Response("", { status: path.endsWith(".svg") ? 503 : 200 });
  await assert.rejects(next.install());
  assert.deepEqual([...stores.keys()], ["hooma-offline-1"]);
  state.network = gone;
  assert.equal(await (await worker.ask("/arena/training", visit))!.text(), "page 1");

  state.network = () => new Response("newer");
  await next.install();
  await next.activate();
  assert.deepEqual([...stores.keys()], ["hooma-offline-2"]);
  state.network = gone;
  assert.equal(await (await next.ask("/arena/training", visit))!.text(), "page 2");
});

test("switched off, a phone forgets what it kept", async () => {
  const { stores, release } = await kept();
  const off = release("off", read("apps/web/offline/worker-off.js"));
  await off.install();
  await off.activate();
  assert.equal(stores.size, 0);
  assert.equal(off.calls.unregistered, true);
  assert.equal(off.ask("/arena/training", visit), undefined);
});

test("the build keeps the page's own files and fails when a part is missing", () => {
  const page = offlinePage(read("apps/web/index.html"));
  assert.doesNotMatch(page, /fonts\.googleapis|fonts\.gstatic|^\s*<script src="https:/m);
  assert.match(page, /tgWebApp/);
  assert.throws(() => offlinePage("<html></html>"), /Telegram script/);

  const chunk = (moduleId: string, imports: string[] = [], css: string[] = []) => ({
    type: "chunk",
    fileName: `assets/${moduleId.split("/").at(-1)}`,
    isEntry: moduleId.endsWith("main.js"),
    moduleIds: [moduleId],
    imports,
    viteMetadata: { importedCss: new Set(css), importedAssets: new Set<string>() },
  });
  const chunks = [
    chunk("/web/main.js", ["assets/shared.js"]),
    chunk("/web/shared.js", ["assets/main.js"], ["assets/shared.css"]),
    chunk("/frontend/dist/entries/arena.js"),
    chunk("/frontend/dist/training/TrainingSection.js"),
    chunk("/frontend/dist/training/TrainingFlow.js"),
    chunk("/frontend/dist/training/RunFlow.js"),
    chunk("/ui/dist/i18n/engine.js"),
    chunk("/ui/dist/i18n/catalogs/ar/play.js"),
    chunk("/frontend/dist/entries/pitch.js"),
  ];
  const bundle = Object.fromEntries(chunks.map((item) => [item.fileName, item])) as never;
  assert.deepEqual(offlineFiles(bundle), [
    "/assets/RunFlow.js",
    "/assets/TrainingFlow.js",
    "/assets/TrainingSection.js",
    "/assets/arena.js",
    "/assets/engine.js",
    "/assets/main.js",
    "/assets/play.js",
    "/assets/shared.css",
    "/assets/shared.js",
  ]);
  for (const part of ["TrainingSection", "TrainingFlow", "RunFlow"]) {
    const without = { ...(bundle as Record<string, unknown>) };
    delete without[`assets/${part}.js`];
    assert.throws(() => offlineFiles(without as never), new RegExp(part));
  }
});
