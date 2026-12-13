import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicGearUpProductListing } from "@hooma/contracts/gear-up";
import type { createGearUpApi } from "./api";

/** Roughly four product pages; older entries are evicted so a long session stays bounded. */
const MAX_COVER_URLS = 96;
/** Signed delivery URLs live five minutes server-side; refresh slightly before they lapse. */
const EXPIRY_MARGIN_MS = 30_000;

interface CoverEntry {
  readonly url: string;
  readonly expiresAt: number | null;
}

function coverKey(product: PublicGearUpProductListing): string | null {
  // The cover image identity, not the product id: replacing the cover must not reuse a stale URL.
  return product.coverImageId ? `${product.id}:${product.coverImageId}` : null;
}

/**
 * Resolves product cover delivery URLs once per (product, cover image), keeps them in a small
 * bounded cache, and refreshes only entries that expired or failed to load.
 */
export function useGearUpCoverUrls(api: ReturnType<typeof createGearUpApi>) {
  const cache = useRef(new Map<string, CoverEntry>());
  const inflight = useRef(new Set<string>());
  const retried = useRef(new Set<string>());
  const mounted = useRef(true);
  const [, setVersion] = useState(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const hydrate = useCallback(
    async (products: readonly PublicGearUpProductListing[]) => {
      const now = Date.now();
      const pending = products.filter((product) => {
        const key = coverKey(product);
        if (!key || inflight.current.has(key)) return false;
        const entry = cache.current.get(key);
        return !entry || (entry.expiresAt !== null && entry.expiresAt - EXPIRY_MARGIN_MS <= now);
      });
      for (const product of pending) inflight.current.add(coverKey(product)!);
      await Promise.all(
        pending.map(async (product) => {
          const key = coverKey(product)!;
          try {
            const delivery = await api.productImageDelivery(product.id, product.coverImageId!);
            cache.current.delete(key);
            cache.current.set(key, {
              url: delivery.contentUrl,
              expiresAt: delivery.expiresAt ? Date.parse(delivery.expiresAt) : null,
            });
            while (cache.current.size > MAX_COVER_URLS) {
              const oldest = cache.current.keys().next().value;
              if (oldest === undefined) break;
              cache.current.delete(oldest);
            }
          } catch {
            cache.current.delete(key);
          } finally {
            inflight.current.delete(key);
          }
        }),
      );
      if (mounted.current) setVersion((current) => current + 1);
    },
    [api],
  );

  const urlFor = useCallback((product: PublicGearUpProductListing): string | null => {
    const key = coverKey(product);
    return key ? (cache.current.get(key)?.url ?? null) : null;
  }, []);

  /** An image that failed to load (typically an expired signed URL) is resolved again. */
  const refresh = useCallback(
    (product: PublicGearUpProductListing) => {
      const key = coverKey(product);
      if (!key || retried.current.has(key)) return;
      retried.current.add(key);
      cache.current.delete(key);
      void hydrate([product]);
    },
    [hydrate],
  );

  return { urlFor, hydrate, refresh };
}
