import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach } from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return {
        format: "module",
        source: "export default {};",
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
for (const key of ["window", "document", "HTMLElement", "Element", "Node", "navigator"]) {
  Object.defineProperty(globalThis, key, {
    value: dom.window[key],
    configurable: true,
    writable: true,
  });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

Object.defineProperty(dom.window.HTMLImageElement.prototype, "decode", {
  configurable: true,
  value() {
    return Promise.resolve();
  },
});

const React = await import("react");
Object.defineProperty(globalThis, "React", {
  value: React,
  configurable: true,
});
const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { HoomaFrontendProvider, useHoomaFrontend } =
  await import("../packages/frontend/src/context");
const { PageBanner } = await import("../packages/frontend/src/page-banner/PageBanner");
const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

function signedVariant(url: string, variant = "master", widthPx = 720) {
  return {
    variant,
    contentUrl: url,
    expiresAt: "2099-11-02T12:00:00.000Z",
    contentType: "image/webp",
    widthPx,
    heightPx: (widthPx * 13) / 18,
  };
}

function slide(
  id: string,
  altText: string | null = null,
  destination: { kind: "INTERNAL" | "EXTERNAL"; url: string } | null = null,
) {
  return {
    id,
    sortOrder: Number(id.replace("slide-", "")) - 1,
    isDecorative: altText === null,
    altText,
    destination,
    variants: [signedVariant(`https://media.example.test/${id}.webp`)],
  };
}

function response(slides: ReturnType<typeof slide>[] = [], enabled = true) {
  return { placementId: "ATHLETES_TOP", enabled, slides };
}

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
  });
}

function mount(body: unknown) {
  globalThis.fetch = async () => json(body);
  return mountWithFetch();
}

function mountWithFetch() {
  return render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "https://api.example.test" } },
      React.createElement(PageBanner, { placementId: "ATHLETES_TOP" }),
    ),
  );
}

async function flushReact() {
  await act(async () => {
    await Promise.resolve();
  });
}

/** Gives any stray background request time to start. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

function findImage(view: ReturnType<typeof render>, fragment: string) {
  const image = [...view.container.querySelectorAll("img")].find((node) =>
    node.src.includes(fragment),
  );
  assert.ok(image, `managed image ${fragment} should be mounted`);
  return image;
}

async function loadImage(image: HTMLImageElement) {
  await act(async () => {
    fireEvent.load(image);
    await Promise.resolve();
  });
}

test("only a decoded mounted image becomes visible and preserves semantics", async () => {
  const view = mount(
    response([slide("slide-1", "Athletes training", { kind: "INTERNAL", url: "/athletes" })]),
  );
  await flushReact();
  const actual = findImage(view, "slide-1");
  assert.equal(actual.getAttribute("fetchpriority"), "high");
  // The page keeps the banner's space from its known size, so nothing jumps when it lands.
  assert.equal(view.container.querySelector(".hooma-lane--media")?.hasAttribute("hidden"), false);
  assert.equal(
    view.container.querySelector("[data-page-banner]")?.getAttribute("data-state"),
    "loading",
  );
  assert.equal(actual.getAttribute("height"), "520");
  assert.equal(actual.style.position, "", "the loading image must take up its own space");
  assert.equal(actual.closest("a")?.style.position, "");
  assert.equal(actual.style.visibility, "hidden");
  await loadImage(actual);
  await waitFor(() => assert.equal(view.getByRole("img", { name: "Athletes training" }), actual));
  assert.ok(!view.container.querySelector(".hooma-lane--media")?.hasAttribute("hidden"));
  assert.equal(
    view.getByRole("link", { name: "Athletes training" }).getAttribute("href"),
    "/athletes",
  );
  assert.equal(actual.getAttribute("width"), "720");
});

test("a revalidated placement reuses decoded artwork on the route switch without a second image load", async () => {
  const originalImage = Object.getOwnPropertyDescriptor(globalThis, "Image");
  const originalRequestAnimationFrame = dom.window.requestAnimationFrame;
  const originalCancelAnimationFrame = dom.window.cancelAnimationFrame;
  const originalNow = Date.now;
  const reads = new Map<string, number>();
  let preparedImageLoads = 0;
  let api: ReturnType<typeof useHoomaFrontend>["api"] | null = null;
  class PreparedImage {
    complete = false;
    naturalWidth = 0;
    onload: ((event: Event) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;
    decoding = "";
    loading = "";
    fetchPriority: "auto" | "high" | "low" = "auto";
    decode() {
      return Promise.resolve();
    }
    removeAttribute() {
      this.complete = false;
      this.naturalWidth = 0;
    }
    set src(_value: string) {
      preparedImageLoads += 1;
      this.complete = true;
      this.naturalWidth = 720;
      this.onload?.(new Event("load"));
    }
  }
  Object.defineProperty(globalThis, "Image", {
    value: PreparedImage as unknown as typeof Image,
    configurable: true,
  });
  dom.window.requestAnimationFrame = (() => 1) as typeof dom.window.requestAnimationFrame;
  dom.window.cancelAnimationFrame = (() => undefined) as typeof dom.window.cancelAnimationFrame;
  globalThis.fetch = async (input) => {
    const placementId = new URL(String(input)).pathname.split("/").at(-1)!;
    reads.set(placementId, (reads.get(placementId) ?? 0) + 1);
    const enabled = placementId === "HOME_TOP" || placementId === "PLAY_TOP";
    return json({
      placementId,
      enabled,
      slides: enabled
        ? [
            {
              id: `${placementId}-slide`,
              artworkVersion: `${placementId}-media-v1`,
              sortOrder: 0,
              isDecorative: true,
              altText: null,
              destination: null,
              variants: [
                {
                  variant: "mobile",
                  contentUrl: `https://media.example.test/${placementId}.webp`,
                  expiresAt: null,
                  delivery: "IMMUTABLE",
                  contentType: "image/webp",
                  widthPx: 720,
                  heightPx: 300,
                },
              ],
            },
          ]
        : [],
    });
  };
  function Route({ placementId }: { readonly placementId: "HOME_TOP" | "PLAY_TOP" }) {
    api = useHoomaFrontend().api;
    return React.createElement(PageBanner, { placementId });
  }
  const transport = { baseUrl: "https://api.example.test" };
  const tree = (placementId: "HOME_TOP" | "PLAY_TOP") =>
    React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(Route, { placementId }),
    );
  try {
    const view = render(tree("HOME_TOP"));
    await waitFor(() => assert.ok(view.container.querySelector('[data-placement="HOME_TOP"] img')));
    await loadImage(view.container.querySelector('[data-placement="HOME_TOP"] img')!);
    await waitFor(() =>
      assert.equal(
        view.container.querySelector('[data-placement="HOME_TOP"]')?.getAttribute("data-state"),
        "ready",
      ),
    );

    assert.ok(api);
    await api!.pageBanners.prefetch("PLAY_TOP");
    await waitFor(() =>
      assert.equal(
        api!.pageBanners.isDecoded("PLAY_TOP", "https://media.example.test/PLAY_TOP.webp"),
        true,
      ),
    );
    assert.equal(api!.pageBanners.peek("PLAY_TOP")?.enabled, true);

    Date.now = () => originalNow() + 15_001;
    assert.equal(api!.pageBanners.peek("PLAY_TOP"), null, "metadata must revalidate after 15s");
    void api!.pageBanners.prefetch("PLAY_TOP");
    view.rerender(tree("PLAY_TOP"));
    await waitFor(() => assert.equal(reads.get("PLAY_TOP"), 2));
    await waitFor(() =>
      assert.equal(
        view.container.querySelector('[data-placement="PLAY_TOP"]')?.getAttribute("data-state"),
        "ready",
      ),
    );
    const banner = view.container.querySelector('[data-placement="PLAY_TOP"]');
    assert.equal(banner?.getAttribute("data-state"), "ready");
    assert.equal(banner?.parentElement?.hasAttribute("hidden"), false);
    assert.ok(
      view.container.querySelector(
        '[data-placement="PLAY_TOP"] img[src="https://media.example.test/PLAY_TOP.webp"]',
      ),
    );
    assert.equal(
      reads.get("PLAY_TOP"),
      2,
      "Prefetch and route mount must share revalidated metadata",
    );
    assert.equal(preparedImageLoads, 1, "The decoded immutable image must not load a second time");
  } finally {
    Date.now = originalNow;
    cleanup();
    if (originalImage) Object.defineProperty(globalThis, "Image", originalImage);
    else Reflect.deleteProperty(globalThis, "Image");
    dom.window.requestAnimationFrame = originalRequestAnimationFrame;
    dom.window.cancelAnimationFrame = originalCancelAnimationFrame;
    globalThis.fetch = originalFetch;
  }
});

test("a failed mounted image invalidates metadata before remounting the same placement", async () => {
  let reads = 0;
  globalThis.fetch = async (input) => {
    const placementId = new URL(String(input)).pathname.split("/").at(-1);
    if (placementId !== "ATHLETES_TOP") return json({ placementId, enabled: false, slides: [] });
    reads++;
    return json(response([slide(`slide-${reads}`)]));
  };
  const transport = { baseUrl: "https://mounted-failure.example.test" };
  const tree = (key: string) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(PageBanner, { placementId: "ATHLETES_TOP", key }),
    );
  const view = render(tree("first"));
  await flushReact();
  fireEvent.error(findImage(view, "slide-1"));
  await flushReact();
  view.rerender(tree("second"));
  await flushReact();
  assert.equal(reads, 2);
  assert.ok(findImage(view, "slide-2"));
});

test("opening a page reads only its own banner, once, even under StrictMode effect replay", async () => {
  const origin = "https://strict-session.example.test";
  const placements: string[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    const placementId = url.pathname.split("/").at(-1)!;
    if (url.origin === origin) placements.push(placementId);
    return json({ placementId, enabled: false, slides: [] });
  };
  const transport = { baseUrl: origin };
  render(
    React.createElement(
      React.StrictMode,
      null,
      React.createElement(
        HoomaFrontendProvider,
        { transport },
        React.createElement(PageBanner, { placementId: "HOME_TOP" }),
      ),
    ),
  );
  await settle();
  assert.deepEqual(placements, ["HOME_TOP"]);
});

test("direct entry starts metadata reads for all approved placements before passive effects", () => {
  const placements = [
    "HOME_TOP",
    "PLAY_TOP",
    "WATCH_TOP",
    "HOOMA_TOP",
    "TEAMS_TOP",
    "PITCH_TOP",
    "PLACES_TOP",
    "REQUESTS_TOP",
    "GEAR_UP_TOP",
    "RIDE_TOP",
    "ATHLETES_TOP",
    "ARENA_TOP",
  ] as const;

  for (const placementId of placements) {
    const events: string[] = [];
    globalThis.fetch = async (input) => {
      events.push(`metadata:${new URL(String(input)).pathname.split("/").at(-1)}`);
      return json({ placementId, enabled: false, slides: [] });
    };
    function PassiveProbe() {
      React.useEffect(() => {
        events.push("passive-effect");
      }, []);
      return null;
    }

    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "https://api.example.test" } },
        React.createElement(
          React.Fragment,
          null,
          React.createElement(PassiveProbe),
          React.createElement(PageBanner, { placementId }),
        ),
      ),
    );

    assert.ok(
      events.indexOf(`metadata:${placementId}`) >= 0 &&
        events.indexOf(`metadata:${placementId}`) < events.indexOf("passive-effect"),
      `${placementId} metadata should start before passive effects on direct entry`,
    );
    view.unmount();
  }
});

test("empty, disabled and API failures leave no optional media-lane footprint", async () => {
  for (const body of [response([], false), response()]) {
    const view = mount(body);
    await flushReact();
    assert.equal(view.container.querySelector(".hooma-lane--media"), null);
    cleanup();
  }
  globalThis.fetch = async () => {
    throw new Error("network unavailable");
  };
  const view = mountWithFetch();
  await flushReact();
  assert.equal(view.container.querySelector(".hooma-lane--media"), null);
});

test("image errors and decoding errors do not leave permanent blank media lanes", async () => {
  const view = mount(response([slide("slide-1")]));
  await flushReact();
  fireEvent.error(findImage(view, "slide-1"));
  await flushReact();
  assert.equal(view.container.querySelector(".hooma-lane--media"), null);
  cleanup();

  const second = mount(response([slide("slide-2")]));
  await flushReact();
  const badImage = findImage(second, "slide-2");
  Object.defineProperty(badImage, "decode", { value: () => Promise.reject(new Error("decode")) });
  await loadImage(badImage);
  await flushReact();
  assert.equal(second.container.querySelector(".hooma-lane--media"), null);
});

test("manual navigation retains old image until the new mounted image decodes", async () => {
  const view = mount(
    response([
      slide("slide-1"),
      slide("slide-2", "Community artwork", {
        kind: "EXTERNAL",
        url: "https://example.test/community",
      }),
    ]),
  );
  await flushReact();
  await loadImage(findImage(view, "slide-1"));
  const old = findImage(view, "slide-1");
  fireEvent.click(view.getByRole("button", { name: "Next banner" }));
  await flushReact();
  assert.equal(findImage(view, "slide-1"), old);
  assert.ok(view.getByRole("button", { name: "Next banner" }));
  const actualNext = findImage(view, "slide-2");
  assert.equal(actualNext.getAttribute("aria-hidden"), "true");
  assert.equal(actualNext.getAttribute("fetchpriority"), "auto");
  await loadImage(actualNext);
  await waitFor(() =>
    assert.equal(view.getByRole("img", { name: "Community artwork" }), actualNext),
  );
  assert.equal(
    view.getByRole("link", { name: "Community artwork" }).getAttribute("rel"),
    "noreferrer noopener",
  );
  assert.equal(view.getByText("2 of 2").textContent, "2 of 2");
});

test("failed slides skip to healthy artwork without hiding the old image", async () => {
  const view = mount(response([slide("slide-1"), slide("slide-2"), slide("slide-3")]));
  await flushReact();
  await loadImage(findImage(view, "slide-1"));
  const previous = findImage(view, "slide-1");
  fireEvent.click(view.getByRole("button", { name: "Next banner" }));
  await flushReact();
  fireEvent.error(findImage(view, "slide-2"));
  await flushReact();
  assert.equal(findImage(view, "slide-1"), previous);
  await loadImage(findImage(view, "slide-3"));
  await waitFor(() =>
    assert.equal(findImage(view, "slide-3").getAttribute("aria-hidden"), "false"),
  );
});

test("expired URLs refresh without losing visible artwork", async () => {
  let reads = 0;
  const slides = [slide("slide-1"), slide("slide-2")];
  globalThis.fetch = async (input) => {
    const placementId = new URL(String(input)).pathname.split("/").at(-1);
    if (placementId !== "ATHLETES_TOP") return json({ placementId, enabled: false, slides: [] });
    reads++;
    return json(
      response(
        reads === 1
          ? slides
          : slides.map((item) => ({
              ...item,
              variants: [
                {
                  ...signedVariant(`https://media.example.test/fresh-${item.id}.webp`),
                  expiresAt: "2099-11-02T12:06:00.000Z",
                },
              ],
            })),
      ),
    );
  };
  const view = mountWithFetch();
  await flushReact();
  await waitFor(() => assert.ok(findImage(view, "slide-1")));
  await loadImage(findImage(view, "slide-1"));
  const visible = findImage(view, "slide-1");
  const originalNow = Date.now;
  Date.now = () => new Date("2099-11-02T11:59:45.000Z").getTime();
  try {
    fireEvent.click(view.getByRole("button", { name: "Next banner" }));
    await waitFor(() => assert.equal(reads, 2));
    assert.equal(findImage(view, "slide-1"), visible);
    await waitFor(() => assert.ok(findImage(view, "fresh-slide-2")));
    await loadImage(findImage(view, "fresh-slide-2"));
    await waitFor(() =>
      assert.equal(findImage(view, "fresh-slide-2").getAttribute("aria-hidden"), "false"),
    );
  } finally {
    Date.now = originalNow;
  }
});

test("mobile DPR selects the smallest adequate processed variant", async () => {
  const priorWidth = window.innerWidth;
  const priorDpr = window.devicePixelRatio;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 1 });
  try {
    const variants = [
      signedVariant("https://media.example.test/master.webp", "master", 2160),
      signedVariant("https://media.example.test/display.webp", "display", 1440),
      signedVariant("https://media.example.test/mobile.webp", "mobile", 720),
    ];
    const view = mount(response([{ ...slide("slide-1"), variants }]));
    await flushReact();
    const image = findImage(view, "mobile.webp");
    await loadImage(image);
    assert.equal(image.getAttribute("aria-hidden"), "false");
  } finally {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: priorWidth });
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: priorDpr });
  }
});

test("expired mobile URL refreshes after viewport switch before downloading", async () => {
  const originalWidth = window.innerWidth;
  const originalDpr = window.devicePixelRatio;
  const originalNow = Date.now;
  let reads = 0;
  const variantSet = (prefix: string) =>
    [
      signedVariant(`https://media.example.test/${prefix}-mobile.webp`, "mobile", 720),
      signedVariant(`https://media.example.test/${prefix}-display.webp`, "display", 1440),
    ].map((variant) => ({
      ...variant,
      expiresAt: prefix === "fresh" ? "2099-11-02T12:06:00.000Z" : "2099-11-02T12:00:00.000Z",
    }));
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1000 });
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 1 });
  globalThis.fetch = async (input) => {
    const placementId = new URL(String(input)).pathname.split("/").at(-1);
    if (placementId !== "ATHLETES_TOP") return json({ placementId, enabled: false, slides: [] });
    reads++;
    return json(
      response([{ ...slide("slide-1"), variants: variantSet(reads === 1 ? "old" : "fresh") }]),
    );
  };
  try {
    const view = mountWithFetch();
    await flushReact();
    await waitFor(() => assert.ok(findImage(view, "old-display.webp")));
    await loadImage(findImage(view, "old-display.webp"));
    const visible = findImage(view, "old-display.webp");
    Date.now = () => new Date("2099-11-02T12:01:00.000Z").getTime();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    await act(async () => {
      fireEvent(window, new window.Event("resize"));
      await Promise.resolve();
    });
    await waitFor(() => assert.equal(reads, 2));
    assert.equal(findImage(view, "old-display.webp"), visible);
    assert.equal(view.container.querySelector('img[src*="old-mobile.webp"]'), null);
    await waitFor(() => assert.ok(findImage(view, "fresh-mobile.webp")));
    await loadImage(findImage(view, "fresh-mobile.webp"));
    await waitFor(() =>
      assert.equal(findImage(view, "fresh-mobile.webp").getAttribute("aria-hidden"), "false"),
    );
    assert.equal(reads, 2, "one variant switch must not poll for signed URLs");
  } finally {
    Date.now = originalNow;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: originalWidth });
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: originalDpr });
  }
});

test("DPR-only variant change renews stale signed URLs", async () => {
  const oldMatchMedia = window.matchMedia;
  const oldDpr = window.devicePixelRatio;
  const oldWidth = window.innerWidth;
  const oldNow = Date.now;
  let notify = () => {};
  let reads = 0;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 1 });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({
      addEventListener: (_name: string, listener: () => void) => {
        notify = listener;
      },
      removeEventListener: () => {},
    }),
  });
  globalThis.fetch = async (input) => {
    const placementId = new URL(String(input)).pathname.split("/").at(-1);
    if (placementId !== "ATHLETES_TOP") return json({ placementId, enabled: false, slides: [] });
    reads++;
    const prefix = reads === 1 ? "old" : "fresh";
    const expiry = reads === 1 ? "2099-11-02T12:00:00.000Z" : "2099-11-02T12:06:00.000Z";
    const variants = [
      signedVariant(`https://media.example.test/${prefix}-mobile.webp`, "mobile", 720),
      signedVariant(`https://media.example.test/${prefix}-display.webp`, "display", 1440),
    ].map((variant) => ({ ...variant, expiresAt: expiry }));
    return json(response([{ ...slide("slide-1"), variants }]));
  };
  try {
    const view = mountWithFetch();
    await flushReact();
    await loadImage(findImage(view, "old-mobile.webp"));
    Date.now = () => new Date("2099-11-02T12:01:00.000Z").getTime();
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3 });
    await act(async () => {
      notify();
      await Promise.resolve();
    });
    await waitFor(() => assert.equal(reads, 2));
    assert.equal(view.container.querySelector('img[src*="old-display.webp"]'), null);
    await waitFor(() => assert.ok(findImage(view, "fresh-display.webp")));
    await loadImage(findImage(view, "fresh-display.webp"));
    await waitFor(() =>
      assert.equal(findImage(view, "fresh-display.webp").getAttribute("aria-hidden"), "false"),
    );
  } finally {
    Date.now = oldNow;
    Object.defineProperty(window, "matchMedia", { configurable: true, value: oldMatchMedia });
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: oldDpr });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: oldWidth });
  }
});

test("decorative linked banners have an accessible name and empty image alt", async () => {
  const view = mount(response([slide("slide-1", null, { kind: "INTERNAL", url: "/athletes" })]));
  await flushReact();
  await loadImage(findImage(view, "slide-1"));
  const link = view.getByRole("link", { name: "Athletes banner" });
  assert.equal(link.getAttribute("href"), "/athletes");
  assert.equal(findImage(view, "slide-1").getAttribute("alt"), "");
});

test("late public reads after unmount never revive retired banner content", async () => {
  let resolveFetch: ((value: Response) => void) | undefined;
  globalThis.fetch = () =>
    new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
  const view = mountWithFetch();
  view.unmount();
  await act(async () => {
    resolveFetch?.(json(response([slide("slide-1")])));
    await Promise.resolve();
  });
  assert.equal(view.container.querySelector("[data-page-banner]"), null);
});

test("failed automatic refresh retries on return without a request loop", async () => {
  const originalNow = Date.now;
  let reads = 0;
  Date.now = () => new Date("2099-11-02T12:01:00.000Z").getTime();
  globalThis.fetch = async (input) => {
    const placementId = new URL(String(input)).pathname.split("/").at(-1);
    if (placementId !== "ATHLETES_TOP") return json({ placementId, enabled: false, slides: [] });
    reads++;
    if (reads === 2) throw new Error("temporary signed URL refresh failure");
    const isFresh = reads > 2;
    return json(
      response([
        {
          ...slide("slide-1"),
          variants: [
            {
              ...signedVariant(`https://media.example.test/${isFresh ? "fresh" : "expired"}.webp`),
              expiresAt: isFresh ? "2099-11-02T12:10:00.000Z" : "2099-11-02T12:00:00.000Z",
            },
          ],
        },
      ]),
    );
  };
  try {
    const view = mountWithFetch();
    await waitFor(() => assert.equal(reads, 2));
    await flushReact();
    assert.equal(reads, 2, "failed refresh must not repeat without a new user event");
    assert.equal(view.container.querySelector(".hooma-lane--media"), null);
    await act(async () => {
      fireEvent(window, new window.Event("focus"));
      await Promise.resolve();
    });
    await waitFor(() => assert.equal(reads, 3));
    await waitFor(() => assert.ok(findImage(view, "fresh.webp")));
    await loadImage(findImage(view, "fresh.webp"));
    await waitFor(() =>
      assert.equal(findImage(view, "fresh.webp").getAttribute("aria-hidden"), "false"),
    );
    assert.equal(reads, 3);
  } finally {
    Date.now = originalNow;
  }
});

test("manual navigation retries an expired slide after a failed read", async () => {
  const originalNow = Date.now;
  Date.now = () => new Date("2099-11-02T12:01:00.000Z").getTime();
  let reads = 0;
  const current = [
    {
      ...slide("slide-1"),
      variants: [
        {
          ...signedVariant("https://media.example.test/visible.webp"),
          expiresAt: "2099-11-02T12:10:00.000Z",
        },
      ],
    },
    {
      ...slide("slide-2"),
      variants: [
        {
          ...signedVariant("https://media.example.test/expired.webp"),
          expiresAt: "2099-11-02T12:00:00.000Z",
        },
      ],
    },
  ];
  globalThis.fetch = async (input) => {
    const placementId = new URL(String(input)).pathname.split("/").at(-1);
    if (placementId !== "ATHLETES_TOP") return json({ placementId, enabled: false, slides: [] });
    reads++;
    if (reads === 2) throw new Error("transient refresh failure");
    return json(
      response(
        reads === 1
          ? current
          : [
              current[0],
              {
                ...current[1],
                variants: [
                  {
                    ...signedVariant("https://media.example.test/fresh-next.webp"),
                    expiresAt: "2099-11-02T12:10:00.000Z",
                  },
                ],
              },
            ],
      ),
    );
  };
  try {
    const view = mountWithFetch();
    await flushReact();
    await loadImage(findImage(view, "visible.webp"));
    const old = findImage(view, "visible.webp");
    fireEvent.click(view.getByRole("button", { name: "Next banner" }));
    await waitFor(() => assert.equal(reads, 2));
    await flushReact();
    assert.equal(findImage(view, "visible.webp"), old);
    fireEvent.click(view.getByRole("button", { name: "Next banner" }));
    await waitFor(() => assert.equal(reads, 3));
    await waitFor(() => assert.ok(findImage(view, "fresh-next.webp")));
    await loadImage(findImage(view, "fresh-next.webp"));
    await waitFor(() =>
      assert.equal(findImage(view, "fresh-next.webp").getAttribute("aria-hidden"), "false"),
    );
  } finally {
    Date.now = originalNow;
  }
});

test("visible-image error retains the frame while a replacement decodes", async () => {
  const view = mount(response([slide("slide-1"), slide("slide-2")]));
  await flushReact();
  const previous = findImage(view, "slide-1");
  await loadImage(previous);
  fireEvent.click(view.getByRole("button", { name: "Next banner" }));
  await flushReact();
  const pending = findImage(view, "slide-2");
  await act(async () => {
    fireEvent.error(previous);
    await Promise.resolve();
  });
  assert.ok(!view.container.querySelector(".hooma-lane--media")?.hasAttribute("hidden"));
  assert.equal(pending.getAttribute("aria-hidden"), "true");
  assert.ok(view.getByRole("button", { name: "Next banner" }));
  await loadImage(pending);
  await waitFor(() => assert.equal(pending.getAttribute("aria-hidden"), "false"));
});

test("late decode of a superseded size does not replace the current slide", async () => {
  const oldWidth = window.innerWidth;
  const oldDpr = window.devicePixelRatio;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 1 });
  let finishOldDecode: (() => void) | undefined;
  try {
    const variants = (id: string) => [
      signedVariant(`https://media.example.test/${id}-mobile.webp`, "mobile", 720),
      signedVariant(`https://media.example.test/${id}-display.webp`, "display", 1440),
    ];
    const view = mount(
      response([
        { ...slide("slide-1"), variants: variants("slide-1") },
        { ...slide("slide-2"), variants: variants("slide-2") },
      ]),
    );
    await flushReact();
    await loadImage(findImage(view, "slide-1-mobile.webp"));
    fireEvent.click(view.getByRole("button", { name: "Next banner" }));
    await flushReact();
    const oldPending = findImage(view, "slide-2-mobile.webp");
    Object.defineProperty(oldPending, "decode", {
      value: () =>
        new Promise<void>((resolve) => {
          finishOldDecode = resolve;
        }),
    });
    await act(async () => {
      fireEvent.load(oldPending);
      await Promise.resolve();
    });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 900 });
    await act(async () => {
      fireEvent(window, new window.Event("resize"));
      await Promise.resolve();
    });
    const current = findImage(view, "slide-2-display.webp");
    await loadImage(current);
    await waitFor(() => assert.equal(current.getAttribute("aria-hidden"), "false"));
    await act(async () => {
      finishOldDecode?.();
      await Promise.resolve();
    });
    assert.equal(current.getAttribute("aria-hidden"), "false");
  } finally {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: oldWidth });
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: oldDpr });
  }
});

test("a banner that has appeared does not start loading the other pages' banners", async () => {
  const requests: string[] = [];
  let decoded!: () => void;
  const originalDecode = dom.window.HTMLImageElement.prototype.decode;
  Object.defineProperty(dom.window.HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: () =>
      new Promise<void>((resolve) => {
        decoded = resolve;
      }),
  });
  globalThis.fetch = async (input) => {
    const id = new URL(String(input), "http://localhost").pathname.split("/").at(-1)!;
    requests.push(id);
    return json(
      id === "HOME_TOP"
        ? { placementId: id, enabled: true, slides: [slide("slide-1")] }
        : { placementId: id, enabled: false, slides: [] },
    );
  };
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "https://api.example.test" } },
        React.createElement(PageBanner, { placementId: "HOME_TOP" }),
      ),
    );
    await waitFor(() => assert.ok(view.container.querySelector("img")));
    assert.deepEqual(requests, ["HOME_TOP"]);
    fireEvent.load(view.container.querySelector("img")!);
    await flushReact();
    await act(async () => {
      decoded();
    });
    await waitFor(() =>
      assert.equal(
        view.container.querySelector("[data-page-banner]")?.getAttribute("data-state"),
        "ready",
      ),
    );
    await settle();
    assert.deepEqual(requests, ["HOME_TOP"]);
  } finally {
    Object.defineProperty(dom.window.HTMLImageElement.prototype, "decode", {
      configurable: true,
      value: originalDecode,
    });
  }
});

test("an expired first variant is refreshed once and then shown", async () => {
  const requests: string[] = [];
  let finishRefresh!: (response: Response) => void;
  let reads = 0;
  const expired = slide("slide-1");
  expired.variants[0]!.expiresAt = new Date(Date.now() + 30_000).toISOString();
  globalThis.fetch = async (input) => {
    const id = new URL(String(input)).pathname.split("/").at(-1)!;
    requests.push(id);
    if (id !== "HOME_TOP") return json({ placementId: id, enabled: false, slides: [] });
    if (++reads === 1) return json({ placementId: id, enabled: true, slides: [expired] });
    return new Promise<Response>((resolve) => {
      finishRefresh = resolve;
    });
  };
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "https://api.example.test" } },
      React.createElement(PageBanner, { placementId: "HOME_TOP" }),
    ),
  );
  await waitFor(() => assert.equal(reads, 2));
  await flushReact();
  assert.deepEqual(requests, ["HOME_TOP", "HOME_TOP"]);
  await act(async () =>
    finishRefresh(json({ placementId: "HOME_TOP", enabled: true, slides: [slide("slide-2")] })),
  );
  await waitFor(() => assert.ok(view.container.querySelector("img")));
  await loadImage(view.container.querySelector("img")!);
  await waitFor(() => assert.ok(view.container.querySelector('[data-state="ready"]')));
  await settle();
  assert.deepEqual(requests, ["HOME_TOP", "HOME_TOP"]);
});

for (const failure of ["metadata", "image", "decode"] as const) {
  test(`terminal ${failure} failure closes the banner without retrying it or loading others`, async () => {
    const requests: string[] = [];
    const decode = dom.window.HTMLImageElement.prototype.decode;
    if (failure === "decode")
      Object.defineProperty(dom.window.HTMLImageElement.prototype, "decode", {
        configurable: true,
        value: () => Promise.reject(new Error("bad artwork")),
      });
    globalThis.fetch = async (input) => {
      const id = new URL(String(input)).pathname.split("/").at(-1)!;
      requests.push(id);
      if (id !== "HOME_TOP") return json({ placementId: id, enabled: false, slides: [] });
      return failure === "metadata"
        ? new Response("{}", { status: 503 })
        : json({ placementId: id, enabled: true, slides: [slide("slide-1")] });
    };
    try {
      const view = render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "https://api.example.test" } },
          React.createElement(PageBanner, { placementId: "HOME_TOP" }),
        ),
      );
      if (failure !== "metadata") {
        await waitFor(() => assert.ok(view.container.querySelector("img")));
        if (failure === "image") fireEvent.error(view.container.querySelector("img")!);
        else await loadImage(view.container.querySelector("img")!);
      }
      await settle();
      assert.deepEqual(requests, ["HOME_TOP"]);
      // No space stays held for a banner that will not appear.
      assert.equal(view.container.querySelector(".hooma-lane--media"), null);
    } finally {
      Object.defineProperty(dom.window.HTMLImageElement.prototype, "decode", {
        configurable: true,
        value: decode,
      });
    }
  });
}

test("a waiting next slide is stacked over the shown one, so the page keeps its height", async () => {
  const view = mount(response([slide("slide-1"), slide("slide-2")]));
  await flushReact();
  await loadImage(findImage(view, "slide-1"));
  fireEvent.click(view.getByRole("button", { name: "Next banner" }));
  await flushReact();
  assert.equal(findImage(view, "slide-2").style.position, "absolute");
  await loadImage(findImage(view, "slide-2"));
  await waitFor(() => assert.equal(findImage(view, "slide-2").style.position, ""));
});
