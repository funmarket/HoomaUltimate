import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicGearUpProductListing } from "@hooma/contracts/gear-up";
import { useHoomaFrontend } from "../context";
import { createGearUpApi } from "./api";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { GearUpDiscoveryFilters } from "./GearUpFilters";
import { GearUpProductPreviewCard } from "./GearUpProductPreviewCard";

const PAGE_SIZE = 24;

export function GearUpProductsPane({
  filters,
  origin,
  onClearFilters,
}: {
  readonly filters: GearUpDiscoveryFilters;
  /** When set, products are ordered by their shop's distance from this device position. */
  readonly origin: GeographicCoordinates | null;
  readonly onClearFilters: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createGearUpApi(transport), [transport]);
  const [items, setItems] = useState<PublicGearUpProductListing[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  // Cover URLs already resolved (or being resolved) are never requested again when the same
  // product reappears after a filter change.
  const requestedImages = useRef(new Set<string>());
  const mounted = useRef(true);
  // Bumped on every new query so a late "load more" page of an older query is discarded.
  const generation = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function hydrateImages(products: readonly PublicGearUpProductListing[]) {
    const pending = products.filter(
      (product) => product.coverImageId && !requestedImages.current.has(product.id),
    );
    for (const product of pending) requestedImages.current.add(product.id);
    const entries = await Promise.all(
      pending.map(async (product) => {
        if (!product.coverImageId) return [product.id, ""] as const;
        try {
          const image = await api.productImageDelivery(product.id, product.coverImageId);
          return [product.id, image.contentUrl] as const;
        } catch {
          requestedImages.current.delete(product.id);
          return [product.id, ""] as const;
        }
      }),
    );
    if (!mounted.current) return;
    setImageUrls((current) => ({
      ...current,
      ...Object.fromEntries(entries.filter((entry) => Boolean(entry[1]))),
    }));
  }

  function query(cursor?: string) {
    return {
      ...(filters.query.trim() ? { q: filters.query.trim() } : {}),
      ...(filters.offer ? { offer: filters.offer } : {}),
      ...(filters.sport ? { sport: filters.sport } : {}),
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.city ? { city: filters.city } : {}),
      ...(filters.houma ? { houma: filters.houma } : {}),
      ...(filters.featured ? { featured: true } : {}),
      ...(cursor ? { cursor } : {}),
      limit: PAGE_SIZE,
    };
  }

  function listPage(cursor?: string) {
    return origin ? api.nearbyProducts(query(cursor), origin) : api.listProducts(query(cursor));
  }

  useEffect(() => {
    let active = true;
    generation.current += 1;
    setLoadingMore(false);
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void listPage()
        .then((page) => {
          if (!active) return;
          setItems([...page.items]);
          setNextCursor(page.nextCursor);
          void hydrateImages(page.items);
        })
        .catch((reason) => {
          if (!active) return;
          setItems([]);
          setNextCursor(null);
          setError(reason instanceof Error ? reason.message : "Unable to load Gear Up products");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [api, filters, origin]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    const issued = generation.current;
    setLoadingMore(true);
    setError("");
    try {
      const page = await listPage(nextCursor);
      if (issued !== generation.current) return;
      setItems((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
      await hydrateImages(page.items);
    } catch (reason) {
      if (issued !== generation.current) return;
      setError(reason instanceof Error ? reason.message : "Unable to load more products");
    } finally {
      if (issued === generation.current) setLoadingMore(false);
    }
  }

  return (
    <section className="gear-up-products-pane">
      {error ? <p className="error">{error}</p> : null}
      {loading && !items.length ? <p className="status">Loading products…</p> : null}

      {!error && items.length ? (
        <section className="gear-up-results" aria-label="Gear Up products" aria-busy={loading}>
          <div className="gear-up-results__heading">
            <h2>Discover products</h2>
            <span>{origin ? "Closest first" : `${items.length} shown`}</span>
          </div>
          <div className="gear-up-product-grid">
            {items.map((product) => (
              <GearUpProductPreviewCard
                key={product.id}
                product={product}
                imageUrl={imageUrls[product.id] ?? null}
                shop={product.shop}
                productHref={`/athletes/gear-up/products/${product.id}`}
                from={origin}
                shopHref={`/athletes/gear-up/shops/${product.shop.placeId}`}
              />
            ))}
          </div>
          {nextCursor ? (
            <button
              type="button"
              className="gear-up-products-pane__load-more"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? "Loading…" : "Load more products"}
            </button>
          ) : null}
        </section>
      ) : null}

      {!loading && !error && !items.length ? (
        <section className="gear-up-empty-state">
          <div className="gear-up-empty-state__mark" aria-hidden="true">
            GU
          </div>
          <h2>No products match these filters yet.</h2>
          <p>Try adjusting your search, sport, category or location filters.</p>
          <div className="gear-up-empty-state__actions">
            <button type="button" onClick={onClearFilters}>
              Clear filters
            </button>
          </div>
        </section>
      ) : null}
    </section>
  );
}
