import { useAthletesText } from "../athletes/use-athletes-text";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicGearUpProductListing } from "@hooma/contracts/gear-up";
import { useHoomaFrontend } from "../context";
import { createGearUpApi } from "./api";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { filterByCategory, filterBySport, type GearUpDiscoveryFilters } from "./GearUpFilters";
import { GearUpProductPreviewCard } from "./GearUpProductPreviewCard";
import { nearbyPositionKey } from "./presentation";
import { useGearUpCoverUrls } from "./useGearUpCoverUrls";

const PAGE_SIZE = 24;
/** Hard bound on one browsing session's list (ten pages); narrower filters reveal the rest. */
const MAX_LISTED = PAGE_SIZE * 10;

export function GearUpProductsPane({
  filters,
  origin,
  onFiltersChange,
  onClearFilters,
}: {
  readonly filters: GearUpDiscoveryFilters;
  /** When set, products are ordered by their shop's distance from this device position. */
  readonly origin: GeographicCoordinates | null;
  readonly onFiltersChange: (
    update: (current: GearUpDiscoveryFilters) => GearUpDiscoveryFilters,
  ) => void;
  readonly onClearFilters: () => void;
}) {
  const { t, language } = useAthletesText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createGearUpApi(transport), [transport]);
  const [items, setItems] = useState<PublicGearUpProductListing[]>([]);
  // A cursor is only valid for the query, and the device position, that produced it.
  const [page, setPage] = useState<{
    cursor: string | null;
    queryKey: string;
    origin: GeographicCoordinates | null;
  }>({ cursor: null, queryKey: "", origin: null });
  const [reloads, setReloads] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const covers = useGearUpCoverUrls(api);
  // Bumped on every new query so a late "load more" page of an older query is discarded.
  const generation = useRef(0);
  const moreRequest = useRef<AbortController | null>(null);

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

  // Identifies the query a cursor belongs to: the filters and the distance-ordering position.
  const queryKey = JSON.stringify([query(), nearbyPositionKey(origin)]);

  function listPage(
    cursor: string | undefined,
    position: GeographicCoordinates | null,
    signal: AbortSignal,
  ) {
    return position
      ? api.nearbyProducts(query(cursor), position, signal)
      : api.listProducts(query(cursor), signal);
  }

  useEffect(() => {
    const controller = new AbortController();
    generation.current += 1;
    moreRequest.current?.abort();
    setLoadingMore(false);
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void listPage(undefined, origin, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setItems([...result.items]);
          setPage({ cursor: result.nextCursor, queryKey, origin });
        })
        .catch((reason) => {
          if (controller.signal.aborted) return;
          // Previous results stay visible so a failed refresh does not collapse the page.
          setError(reason instanceof Error ? reason.message : "Unable to load Gear Up products");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [api, queryKey, reloads]);

  async function loadMore() {
    if (!page.cursor || page.queryKey !== queryKey || loadingMore) return;
    const issued = generation.current;
    const controller = new AbortController();
    moreRequest.current = controller;
    setLoadingMore(true);
    setError("");
    try {
      // The cursor continues the ordering of the position that produced it.
      const result = await listPage(page.cursor, page.origin, controller.signal);
      if (issued !== generation.current) return;
      setItems((current) => [...current, ...result.items].slice(0, MAX_LISTED));
      setPage({ cursor: result.nextCursor, queryKey, origin: page.origin });
    } catch (reason) {
      if (issued !== generation.current) return;
      setError(reason instanceof Error ? reason.message : "Unable to load more products");
    } finally {
      if (issued === generation.current) setLoadingMore(false);
    }
  }

  // Cover URLs, failure marks and pending cover requests follow the products actually listed.
  useEffect(() => {
    covers.retainOnly(items);
  }, [items, covers.retainOnly]);

  const hasMore = page.cursor !== null && page.queryKey === queryKey && !loading;
  const canLoadMore = hasMore && items.length < MAX_LISTED;

  return (
    <section className="gear-up-products-pane">
      {error ? (
        <p className="error" role="alert">
          {language === "en" ? error : t("loadProductsError")}
          {items.length ? ` ${t("previousResults")} ` : " "}
          <button type="button" className="gear-up-retry" onClick={() => setReloads((n) => n + 1)}>
            {t("retry")}
          </button>
        </p>
      ) : null}
      {loading && !items.length ? <p className="status">{t("loadingProducts")}</p> : null}

      {items.length ? (
        <section className="gear-up-results" aria-label={t("gearProducts")} aria-busy={loading}>
          <div className="gear-up-results__heading">
            <h2>{t("discoverProducts")}</h2>
            <span>{origin ? t("closest") : t("shownCount", { count: items.length })}</span>
          </div>
          <div className="gear-up-product-grid">
            {items.map((product) => (
              <GearUpProductPreviewCard
                key={product.id}
                product={product}
                imageUrl={covers.urlFor(product)}
                onNearViewport={() => covers.resolve(product)}
                onImageError={() => covers.imageFailed(product)}
                shop={product.shop}
                productHref={`/athletes/gear-up/products/${product.id}`}
                from={origin}
                onSelectSport={(sport) =>
                  onFiltersChange((current) => filterBySport(current, sport))
                }
                onSelectCategory={(category) =>
                  onFiltersChange((current) => filterByCategory(current, category))
                }
                shopHref={`/athletes/gear-up/shops/${product.shop.placeId}`}
              />
            ))}
          </div>
          {hasMore && !canLoadMore ? (
            <p className="gear-up-results__limit">{t("productLimit", { count: MAX_LISTED })}</p>
          ) : null}
          {canLoadMore ? (
            <button
              type="button"
              className="gear-up-text-action"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? t("loading") : t("loadProducts")}
            </button>
          ) : null}
        </section>
      ) : null}

      {!loading && !error && !items.length ? (
        <section className="gear-up-empty-state">
          <div className="gear-up-empty-state__mark" aria-hidden="true">
            GU
          </div>
          <h2>{t("noProducts")}</h2>
          <p>{t("adjustProducts")}</p>
          <div className="gear-up-empty-state__actions">
            <button type="button" onClick={onClearFilters}>
              {t("clearFilters")}
            </button>
          </div>
        </section>
      ) : null}
    </section>
  );
}
