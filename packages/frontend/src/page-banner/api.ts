import {
  PAGE_BANNER_LOCALES,
  PAGE_BANNER_PLACEMENT_IDS,
  type PageBannerLocale,
  type PageBannerPlacementId,
} from "@hooma/contracts/page-banner";
import { request, type HoomaTransport } from "../http";
import {
  createArtworkPreparation,
  requiredArtworkWidth,
  reuseArtworkUrls,
  selectArtworkVariant,
  isArtworkFresh,
} from "./artwork";
import { initialPageBannerLocale } from "./locale";

export interface PageBannerPublicVariant {
  readonly variant: string;
  readonly contentUrl: string;
  readonly expiresAt: string | null;
  readonly delivery?: "SIGNED" | "IMMUTABLE";
  readonly contentType: string;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface PageBannerPublicSlide {
  readonly id: string;
  readonly artworkVersion?: string;
  readonly sortOrder: number;
  readonly isDecorative: boolean;
  readonly altText: string | null;
  readonly destination: {
    readonly kind: "INTERNAL" | "EXTERNAL";
    readonly url: string;
  } | null;
  readonly variants: readonly PageBannerPublicVariant[];
}

export interface PageBannerPublicResponse {
  readonly placementId: PageBannerPlacementId;
  readonly enabled: boolean;
  /** The language set served (requested, else English); null for the current artwork. */
  readonly locale?: PageBannerLocale | null;
  readonly slides: readonly PageBannerPublicSlide[];
}

export interface PageBannerPublicReadOptions {
  readonly forceFresh?: boolean;
}

const PUBLIC_READ_FRESH_MS = 15_000;
const MAX_CACHED_PLACEMENTS = PAGE_BANNER_PLACEMENT_IDS.length;

/** Every cache, request and generation is scoped to one placement in one visitor language. */
type ReadKey = `${PageBannerPlacementId}|${PageBannerLocale}`;
const readKey = (placementId: PageBannerPlacementId, locale: PageBannerLocale): ReadKey =>
  `${placementId}|${locale}`;

type CachedRead = {
  readonly data: PageBannerPublicResponse;
  readonly freshUntil: number;
};

function hasUsableArtwork(data: PageBannerPublicResponse, now: number): boolean {
  return data.slides.every((slide) =>
    slide.variants.every((variant) => isArtworkFresh(variant, now)),
  );
}

export function createPageBannerApi(
  transport: HoomaTransport,
  artworkOptions: Parameters<typeof createArtworkPreparation>[0] = {},
  initialLocale: PageBannerLocale = initialPageBannerLocale(),
) {
  const cache = new Map<ReadKey, CachedRead>();
  const artworkReads = new Map<ReadKey, PageBannerPublicResponse>();
  const inFlight = new Map<
    ReadKey,
    { readonly promise: Promise<PageBannerPublicResponse>; readonly forced: boolean }
  >();
  const generations = new Map<ReadKey, number>();
  let locale = initialLocale;
  const localeListeners = new Set<() => void>();
  let activeOwner: { placementId: PageBannerPlacementId; settled: boolean } | null = null;
  let backgroundAllowed = false;
  const backgroundWaiters = new Set<() => void>();
  const artwork = createArtworkPreparation({
    ...artworkOptions,
    canStartBackground: () => backgroundAllowed,
  });

  function beginActive(placementId: PageBannerPlacementId) {
    const owner = { placementId, settled: false };
    activeOwner = owner;
    backgroundAllowed = false;
    return {
      settle() {
        if (activeOwner !== owner || owner.settled) return;
        owner.settled = true;
        backgroundAllowed = true;
        const waiters = [...backgroundWaiters];
        backgroundWaiters.clear();
        for (const resume of waiters) resume();
        artwork.resumeBackground();
      },
      release() {
        if (activeOwner !== owner) return;
        activeOwner = null;
        backgroundAllowed = false;
      },
    };
  }

  async function waitForBackground() {
    while (!backgroundAllowed) await new Promise<void>((resolve) => backgroundWaiters.add(resolve));
  }
  const requestedReads = new Set<ReadKey>();
  let sessionPreparation: Promise<void> | null = null;

  function getLocale(): PageBannerLocale {
    return locale;
  }

  /** Switches the visitor language. Reads already cached for other languages stay cached. */
  function setLocale(next: PageBannerLocale) {
    if (next === locale) return;
    locale = next;
    for (const listener of [...localeListeners]) listener();
  }

  function subscribeLocale(listener: () => void) {
    localeListeners.add(listener);
    return () => {
      localeListeners.delete(listener);
    };
  }

  /** Admin changes can move any language set of a placement, so every language is dropped. */
  function invalidate(placementId: PageBannerPlacementId) {
    artwork.invalidate(placementId);
    for (const language of PAGE_BANNER_LOCALES) {
      const key = readKey(placementId, language);
      cache.delete(key);
      artworkReads.delete(key);
      generations.set(key, (generations.get(key) ?? 0) + 1);
      inFlight.delete(key);
    }
  }

  function peek(placementId: PageBannerPlacementId): PageBannerPublicResponse | null {
    const key = readKey(placementId, locale);
    const cached = cache.get(key);
    const now = Date.now();
    if (!cached || cached.freshUntil <= now || !hasUsableArtwork(cached.data, now)) {
      if (cached) cache.delete(key);
      return null;
    }
    cache.delete(key);
    cache.set(key, cached);
    return cached.data;
  }

  function publicRead(
    placementId: PageBannerPlacementId,
    options: PageBannerPublicReadOptions = {},
  ): Promise<PageBannerPublicResponse> {
    const language = locale;
    const key = readKey(placementId, language);
    requestedReads.add(key);
    const forced = options.forceFresh === true;
    const now = Date.now();
    const cached = cache.get(key);
    if (!forced && cached) {
      if (cached.freshUntil > now && hasUsableArtwork(cached.data, now)) {
        cache.delete(key);
        cache.set(key, cached);
        return Promise.resolve(cached.data);
      }
      cache.delete(key);
    }

    const existing = inFlight.get(key);
    if (existing && (!forced || existing.forced)) return existing.promise;

    if (forced) {
      cache.delete(key);
      inFlight.delete(key);
    }
    const generation = (generations.get(key) ?? 0) + 1;
    generations.set(key, generation);

    const promise = request<PageBannerPublicResponse>(
      transport,
      `/api/public/v1/banners/${encodeURIComponent(placementId)}?locale=${encodeURIComponent(language)}`,
      { headers: { "X-Hooma-PageBanner-Delivery": "immutable" } },
    )
      .then(async (data): Promise<PageBannerPublicResponse> => {
        if (generations.get(key) !== generation) {
          const newerRequest = inFlight.get(key)?.promise;
          if (newerRequest) return newerRequest;
          const newerCachedRead = cache.get(key);
          if (
            newerCachedRead &&
            newerCachedRead.freshUntil > Date.now() &&
            hasUsableArtwork(newerCachedRead.data, Date.now())
          ) {
            return newerCachedRead.data;
          }
          throw new Error("PageBanner read was superseded before completion");
        }
        // Public routes are same-origin in the app, and honor explicit API origins in other transports.
        if (transport.baseUrl)
          data = {
            ...data,
            slides: data.slides.map((slide) => ({
              ...slide,
              variants: slide.variants.map((variant) => ({
                ...variant,
                contentUrl:
                  variant.delivery === "IMMUTABLE"
                    ? new URL(variant.contentUrl, transport.baseUrl).href
                    : variant.contentUrl,
              })),
            })),
          };
        const artworkIsUsable = hasUsableArtwork(data, Date.now());
        if (forced && !artworkIsUsable) {
          throw new Error(
            "PageBanner response did not contain a fresh signed URL or valid immutable artwork",
          );
        }
        const current =
          !forced && artworkIsUsable
            ? reuseArtworkUrls(artworkReads.get(key), data, Date.now())
            : data;
        artworkReads.delete(key);
        if (artworkIsUsable && current.enabled) artworkReads.set(key, current);
        while (artworkReads.size > MAX_CACHED_PLACEMENTS) {
          const oldest = artworkReads.keys().next().value;
          if (oldest === undefined) break;
          artworkReads.delete(oldest);
          const [oldestPlacement, oldestLocale] = oldest.split("|") as [
            PageBannerPlacementId,
            PageBannerLocale,
          ];
          if (oldestLocale === locale) artwork.invalidate(oldestPlacement);
        }
        // Artwork preparation follows the visitor's language now: a late response for a
        // language the visitor has left is cached as data but never decoded or painted.
        if (language !== locale) {
          // Superseded by a language switch: keep the data, leave the visible artwork alone.
        } else if (forced) artwork.invalidate(placementId);
        else artwork.reconcile(current, requiredArtworkWidth());
        if (generations.get(key) === generation && artworkIsUsable) {
          cache.set(key, { data: current, freshUntil: Date.now() + PUBLIC_READ_FRESH_MS });
          while (cache.size > MAX_CACHED_PLACEMENTS) {
            const oldest = cache.keys().next().value;
            if (oldest === undefined) break;
            cache.delete(oldest);
          }
        }
        return current;
      })
      .finally(() => {
        if (inFlight.get(key)?.promise === promise) inFlight.delete(key);
      });
    inFlight.set(key, { promise, forced });
    return promise;
  }

  function prefetch(placementId: PageBannerPlacementId) {
    // Navigation hints pause new unrelated work before a lazy route mounts.
    if (activeOwner?.placementId !== placementId) beginActive(placementId);
    const key = readKey(placementId, locale);
    const read = publicRead(placementId);
    const generation = generations.get(key);
    void read
      .then((data) => {
        if (generations.get(key) === generation && key === readKey(placementId, locale))
          return prepareArtwork(data, "active", key);
      })
      .catch(() => undefined);
    return read;
  }

  function prepareArtwork(
    data: PageBannerPublicResponse,
    priority: "active" | "background",
    key: ReadKey,
  ) {
    const slide = data.slides[0];
    const variant = slide ? selectArtworkVariant(slide, requiredArtworkWidth()) : null;
    return artwork.prepare(data, requiredArtworkWidth(), priority).catch(() => {
      const current = artworkReads.get(key);
      if (
        variant &&
        current?.slides.some(
          (item) =>
            item.id === slide?.id &&
            item.artworkVersion === slide?.artworkVersion &&
            item.variants.some((image) => image.contentUrl === variant.contentUrl),
        )
      )
        invalidate(data.placementId);
    });
  }

  /** Warms each placement for the visitor's current language only, never the other six. */
  function prepareSession(): Promise<void> {
    if (sessionPreparation) return sessionPreparation;
    sessionPreparation = (async () => {
      for (const placementId of PAGE_BANNER_PLACEMENT_IDS) {
        while (!backgroundAllowed) await waitForBackground();
        const key = readKey(placementId, locale);
        if (requestedReads.has(key)) continue;
        try {
          const read = publicRead(placementId);
          const generation = generations.get(key);
          const data = await read;
          while (!backgroundAllowed) await waitForBackground();
          if (generations.get(key) === generation && key === readKey(placementId, locale))
            void prepareArtwork(data, "background", key);
        } catch {
          // Preparation is optional and never restarts a failed active request.
        }
      }
    })();
    return sessionPreparation;
  }

  return {
    publicRead,
    peek,
    isDecoded: artwork.isDecoded,
    beginActive,
    prefetch,
    prepareSession,
    invalidate,
    getLocale,
    setLocale,
    subscribeLocale,
  };
}
