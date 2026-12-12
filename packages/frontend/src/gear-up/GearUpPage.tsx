import { useEffect, useMemo, useState } from "react";
import type { PublicGearUpShop } from "@hooma/contracts/gear-up";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { AthletesHubTabs } from "../athletes/AthletesHubTabs";
import { useNearbyDevicePosition } from "../maps/device/useNearbyDevicePosition";
import { createGearUpApi } from "./api";
import {
  GearUpFilters,
  NO_GEAR_UP_FILTERS,
  hasDiscoveryFilters,
  type GearUpDiscoveryFilters,
} from "./GearUpFilters";
import { GearUpProductsPane } from "./GearUpProductsPane";
import { GearUpShopCard } from "./GearUpShopCard";

export function GearUpPage() {
  const { transport } = useHoomaFrontend();
  const [mode, setMode] = useState<"stores" | "products">("stores");
  const api = useMemo(() => createGearUpApi(transport), [transport]);
  const [filters, setFilters] = useState<GearUpDiscoveryFilters>(NO_GEAR_UP_FILTERS);
  const [optionSeed, setOptionSeed] = useState<PublicGearUpShop[]>([]);
  const [shops, setShops] = useState<PublicGearUpShop[]>([]);
  const nearby = useNearbyDevicePosition("You can still search by city or area.", {
    locateWhenGranted: true,
  });
  const nearbyPoint = nearby.point;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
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
      void (nearbyPoint ? api.nearbyShops(query, nearbyPoint) : api.listShops(query))
        .then((items) => {
          if (!active) return;
          setShops(items);
          // City/Houma options come from the first unfiltered load; later filtered loads must
          // not shrink the choices the person is still allowed to pick.
          if (!hasDiscoveryFilters(filters))
            setOptionSeed((current) => (current.length ? current : items));
        })
        .catch((reason) => {
          if (!active) return;
          setShops([]);
          setError(reason instanceof Error ? reason.message : "Unable to load Gear Up shops");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [api, filters, nearbyPoint]);

  const cities = useMemo(
    () =>
      [
        ...new Set(
          optionSeed
            .map((shop) => shop.place.city)
            .filter((value): value is string => Boolean(value)),
        ),
      ].sort(),
    [optionSeed],
  );

  const houmas = useMemo(
    () =>
      [
        ...new Set(
          optionSeed
            .filter((shop) => !filters.city || shop.place.city === filters.city)
            .map((shop) => shop.place.houma)
            .filter((value): value is string => Boolean(value)),
        ),
      ].sort(),
    [filters.city, optionSeed],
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
              <p className="error">{error}</p>
            </div>
          ) : null}
          {loading && !shops.length ? (
            <div className="hooma-lane--content">
              <p className="status">Loading Gear Up shops…</p>
            </div>
          ) : null}

          {!error && shops.length ? (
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
