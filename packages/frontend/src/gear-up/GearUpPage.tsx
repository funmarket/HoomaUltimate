import { useEffect, useMemo, useState } from "react";
import type { GearUpLocationOption, PublicGearUpShop } from "@hooma/contracts/gear-up";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { AthletesHubTabs } from "../athletes/AthletesHubTabs";
import { useNearbyDevicePosition } from "../maps/device/useNearbyDevicePosition";
import { createGearUpApi } from "./api";
import { GearUpFilters, NO_GEAR_UP_FILTERS, type GearUpDiscoveryFilters } from "./GearUpFilters";
import { GearUpProductsPane } from "./GearUpProductsPane";
import { GearUpShopCard } from "./GearUpShopCard";

export function GearUpPage() {
  const { transport } = useHoomaFrontend();
  const [mode, setMode] = useState<"stores" | "products">("stores");
  const api = useMemo(() => createGearUpApi(transport), [transport]);
  const [filters, setFilters] = useState<GearUpDiscoveryFilters>(NO_GEAR_UP_FILTERS);
  const [locations, setLocations] = useState<readonly GearUpLocationOption[]>([]);
  const [shops, setShops] = useState<PublicGearUpShop[]>([]);
  const nearby = useNearbyDevicePosition("You can still search by city or area.", {
    locateWhenGranted: true,
  });
  const nearbyPoint = nearby.point;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void api
      .locationOptions(controller.signal)
      .then((options) => {
        if (!controller.signal.aborted) setLocations(options);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [api]);

  useEffect(() => {
    // Products have their own query; the store list is not requested while it is hidden.
    if (mode !== "stores") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      const query = {
        ...(filters.query.trim() ? { q: filters.query.trim() } : {}),
        ...(filters.source ? { source: filters.source } : {}),
        ...(filters.offer ? { offer: filters.offer } : {}),
        ...(filters.sport ? { sport: filters.sport } : {}),
        ...(filters.category ? { category: filters.category } : {}),
        ...(filters.city ? { city: filters.city } : {}),
        ...(filters.houma ? { houma: filters.houma } : {}),
        limit: 100,
      };
      void (
        nearbyPoint
          ? api.nearbyShops(query, nearbyPoint, controller.signal)
          : api.listShops(query, controller.signal)
      )
        .then((items) => {
          if (controller.signal.aborted) return;
          setShops(items);
        })
        .catch((reason) => {
          if (controller.signal.aborted) return;
          // Previous results stay visible so a failed refresh does not collapse the page.
          setError(reason instanceof Error ? reason.message : "Unable to load Gear Up shops");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [api, filters, nearbyPoint, mode, reloads]);

  const cities = useMemo(() => locations.map((option) => option.city), [locations]);
  const houmas = useMemo(
    () =>
      filters.city
        ? (locations.find((option) => option.city.toLowerCase() === filters.city.toLowerCase())
            ?.houmas ?? [])
        : [...new Set(locations.flatMap((option) => option.houmas))].sort(),
    [filters.city, locations],
  );

  return (
    <section className="gear-up-page">
      <PageBanner placementId="GEAR_UP_TOP" className="page-banner--gear-up" />
      <div className="hooma-lane--content">
        <header className="gear-up-header">
          <h1 className="gear-up-page__title">Gear Up</h1>
          <a className="gear-up-add-store-link" href="/athletes/gear-up/add-store">
            + Add store
          </a>
        </header>
      </div>
      <div className="hooma-lane--nav">
        <AthletesHubTabs active="gear-up" />
      </div>

      <div className="hooma-lane--nav">
        <div className="gear-up-discovery-mode" role="group" aria-label="Gear Up discovery mode">
          <button
            type="button"
            className={`gear-up-discovery-mode__option${mode === "stores" ? " is-active" : ""}`}
            aria-pressed={mode === "stores"}
            onClick={() => setMode("stores")}
          >
            Stores
          </button>
          <button
            type="button"
            className={`gear-up-discovery-mode__option${mode === "products" ? " is-active" : ""}`}
            aria-pressed={mode === "products"}
            onClick={() => setMode("products")}
          >
            Products
          </button>
        </div>
      </div>

      <div className="hooma-lane--content">
        <GearUpFilters
          value={filters}
          mode={mode}
          cities={cities}
          houmas={houmas}
          nearbyActive={Boolean(nearbyPoint)}
          nearbyPending={nearby.pending}
          onNearbyToggle={() => {
            if (nearbyPoint) nearby.clear();
            else void nearby.locate();
          }}
          onChange={setFilters}
        />
        {nearby.error ? (
          <p role="alert" className="gear-up-nearby-note">
            {nearby.error}
          </p>
        ) : null}
      </div>

      {mode === "stores" ? (
        <>
          {error ? (
            <div className="hooma-lane--content">
              <p className="error" role="alert">
                {error}
                {shops.length ? " Showing the previous results. " : " "}
                <button
                  type="button"
                  className="gear-up-retry"
                  onClick={() => setReloads((n) => n + 1)}
                >
                  Retry
                </button>
              </p>
            </div>
          ) : null}
          {loading && !shops.length ? (
            <div className="hooma-lane--content">
              <p className="status">Loading Gear Up shops…</p>
            </div>
          ) : null}

          {shops.length ? (
            <div className="hooma-lane--content">
              <section className="gear-up-results" aria-label="Gear Up shops" aria-busy={loading}>
                <div className="gear-up-results__heading">
                  <h2>Discover stores</h2>
                  <span>{nearbyPoint ? "Closest first" : `${shops.length} found`}</span>
                </div>
                <div className="gear-up-shop-list">
                  {shops.map((shop) => (
                    <GearUpShopCard key={shop.place.id} shop={shop} from={nearbyPoint} />
                  ))}
                </div>
              </section>
            </div>
          ) : null}

          {!loading && !error && !shops.length ? (
            <div className="hooma-lane--content">
              <section className="gear-up-empty-state">
                <div className="gear-up-empty-state__mark" aria-hidden="true">
                  GU
                </div>
                <h2>No shops match these filters yet.</h2>
                <p>
                  Try adjusting your search or filters, or help the community by adding a Store.
                </p>
                <div className="gear-up-empty-state__actions">
                  <button type="button" onClick={() => setFilters(NO_GEAR_UP_FILTERS)}>
                    Clear filters
                  </button>
                  <a href="/athletes/gear-up/add-store">Add Store</a>
                </div>
              </section>
            </div>
          ) : null}
        </>
      ) : (
        <div className="hooma-lane--content">
          <GearUpProductsPane
            filters={filters}
            origin={nearbyPoint}
            onClearFilters={() => setFilters(NO_GEAR_UP_FILTERS)}
          />
        </div>
      )}
    </section>
  );
}
