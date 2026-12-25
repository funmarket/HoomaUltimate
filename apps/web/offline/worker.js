/*
 * Lets Arena training open without a signal. The build puts BUILD in front of this file: the page,
 * and the exact files of that same build. A phone therefore keeps one complete version or none.
 * Answers from /api/ are never read or kept here.
 */
const PREFIX = "hooma-offline-";
const CACHE = PREFIX + BUILD.version;
const PAGE = "/index.html";
/** A signal too weak to open Arena within this time counts as none. */
const PATIENCE_MS = 4000;

const clearOthers = async (keep) => {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith(PREFIX) && name !== keep)
      .map((name) => caches.delete(name)),
  );
};
const kept = async (path) => (await caches.open(CACHE)).match(path);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        await cache.addAll(BUILD.files);
        // Written last: with the page in place, everything it needs is there.
        await cache.put(
          PAGE,
          new Response(BUILD.page, { headers: { "Content-Type": "text/html; charset=utf-8" } }),
        );
      } catch (reason) {
        await caches.delete(CACHE);
        throw reason;
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(clearOthers(CACHE).then(() => self.clients.claim()));
});

/** HOOMA itself first; what the phone kept when that fails, or takes too long. */
async function newest(request, path) {
  const online = fetch(request);
  // It may still fail after the kept copy was given.
  online.catch(() => undefined);
  let timer;
  const slow = new Promise((resolve) => {
    timer = setTimeout(resolve, PATIENCE_MS);
  });
  try {
    const answer = await Promise.race([online, slow]);
    return answer ?? (await kept(path)) ?? (await online);
  } catch (reason) {
    const copy = await kept(path);
    if (copy) return copy;
    throw reason;
  } finally {
    clearTimeout(timer);
  }
}

/** Exercise pictures are kept once they were shown: nobody downloads those of the other person. */
async function picture(request, path) {
  const copy = await kept(path);
  if (copy) return copy;
  const answer = await fetch(request);
  if (answer.ok && answer.headers.get("content-type")?.startsWith("image/")) {
    const store = (await caches.open(CACHE)).put(path, answer.clone());
    // A full phone still shows the picture.
    await store.catch(() => undefined);
  }
  return answer;
}

/** Without a signal every other page leads to the part that works. */
async function elsewhere(request) {
  try {
    return await fetch(request);
  } catch (reason) {
    if (await kept(PAGE)) return Response.redirect("/gamers", 302);
    throw reason;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    const training = ["/gamers", "/gamers/training"].includes(url.pathname);
    event.respondWith(training ? newest(request, PAGE) : elsewhere(request));
  } else if (/^\/training\/[a-z-]+\.webp$/.test(url.pathname)) {
    event.respondWith(picture(request, url.pathname));
  } else if (BUILD.files.includes(url.pathname)) {
    event.respondWith(
      url.pathname.startsWith("/assets/")
        ? // Its name changes with its content, so the kept copy is never old.
          kept(url.pathname).then((copy) => copy ?? fetch(request))
        : newest(request, url.pathname),
    );
  }
});
