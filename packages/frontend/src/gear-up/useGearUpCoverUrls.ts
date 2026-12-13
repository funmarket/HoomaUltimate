import { useCallback, useEffect, useRef, useState } from "react";
import type { GearUpProduct } from "@hooma/contracts/gear-up";
import type { createGearUpApi } from "./api";

/** Signed delivery URLs live five minutes server-side; refresh slightly before they lapse. */
const EXPIRY_MARGIN_MS = 30_000;

interface CoverEntry {
  readonly url: string;
  readonly expiresAt: number | null;
  /** Failed loads of this cover so far; a second failure falls back to the placeholder. */
  readonly failures: number;
}

type CoverProduct = Pick<GearUpProduct, "id" | "coverImageId">;

/** The cover image identity, not the product id: replacing the cover must not reuse a stale URL. */
export function gearUpCoverKey(product: CoverProduct): string | null {
  return product.coverImageId ? `${product.id}:${product.coverImageId}` : null;
}

/**
 * Resolves product cover delivery URLs on demand (when a tile nears the viewport) and keeps them
 * only for the products the page currently lists, so memory and requests follow what is shown.
 * A cover whose URL expired or failed to load is resolved once more, then shows the placeholder.
 */
export function useGearUpCoverUrls(api: ReturnType<typeof createGearUpApi>) {
  const entries = useRef(new Map<string, CoverEntry>());
  const failed = useRef(new Set<string>());
  const inflight = useRef(new Map<string, AbortController>());
  const mounted = useRef(true);
  const [, setVersion] = useState(0);

  useEffect(() => {
    mounted.current = true;
    const pending = inflight.current;
    return () => {
      mounted.current = false;
      for (const controller of pending.values()) controller.abort();
      pending.clear();
    };
  }, []);

  const load = useCallback(
    async (product: CoverProduct, key: string, failures: number) => {
      const controller = new AbortController();
      inflight.current.set(key, controller);
      try {
        const delivery = await api.productImageDelivery(
          product.id,
          product.coverImageId!,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        entries.current.set(key, {
          url: delivery.contentUrl,
          expiresAt: delivery.expiresAt ? Date.parse(delivery.expiresAt) : null,
          failures,
        });
      } catch {
        if (controller.signal.aborted) return;
        failed.current.add(key);
      } finally {
        if (inflight.current.get(key) === controller) inflight.current.delete(key);
      }
      if (mounted.current && !controller.signal.aborted) setVersion((current) => current + 1);
    },
    [api],
  );

  /** Called when a tile nears the viewport; a no-op for covers already resolved or in flight. */
  const resolve = useCallback(
    (product: CoverProduct) => {
      const key = gearUpCoverKey(product);
      if (!key || failed.current.has(key) || inflight.current.has(key)) return;
      const entry = entries.current.get(key);
      const fresh =
        entry && (entry.expiresAt === null || entry.expiresAt - EXPIRY_MARGIN_MS > Date.now());
      if (!fresh) void load(product, key, entry?.failures ?? 0);
    },
    [load],
  );

  /** An image that failed to load (typically an expired signed URL) is resolved once more. */
  const imageFailed = useCallback(
    (product: CoverProduct) => {
      const key = gearUpCoverKey(product);
      if (!key || inflight.current.has(key)) return;
      const failures = (entries.current.get(key)?.failures ?? 0) + 1;
      if (failures > 1) {
        entries.current.delete(key);
        failed.current.add(key);
        setVersion((current) => current + 1);
        return;
      }
      entries.current.delete(key);
      void load(product, key, failures);
    },
    [load],
  );

  /** Drops cache, failure marks and pending work for products that are no longer listed. */
  const retainOnly = useCallback((products: readonly CoverProduct[]) => {
    const keep = new Set<string>();
    for (const product of products) {
      const key = gearUpCoverKey(product);
      if (key) keep.add(key);
    }
    for (const key of entries.current.keys()) if (!keep.has(key)) entries.current.delete(key);
    for (const key of failed.current) if (!keep.has(key)) failed.current.delete(key);
    for (const [key, controller] of inflight.current) {
      if (keep.has(key)) continue;
      controller.abort();
      inflight.current.delete(key);
    }
  }, []);

  const urlFor = useCallback((product: CoverProduct): string | null => {
    const key = gearUpCoverKey(product);
    return key ? (entries.current.get(key)?.url ?? null) : null;
  }, []);

  return { urlFor, resolve, imageFailed, retainOnly };
}
