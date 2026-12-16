import { useAthletesText } from "../athletes/use-athletes-text";
import { useEffect, useMemo, useState } from "react";
import type { GearUpLocationOptions, PublicGearUpShop } from "@hooma/contracts/gear-up";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { AthletesHubTabs } from "../athletes/AthletesHubTabs";
import { useNearbyDevicePosition } from "../maps/device/useNearbyDevicePosition";
import { createGearUpApi } from "./api";
import {
  GearUpFilters,
  NO_GEAR_UP_FILTERS,
  filterByCategory,
  filterBySport,
  type GearUpDiscoveryFilters,
} from "./GearUpFilters";
import { GearUpProductsPane } from "./GearUpProductsPane";
import { nearbyPositionKey } from "./presentation";
import { GearUpShopCard } from "./GearUpShopCard";

export function GearUpPage() {
  const { t, language } = useAthletesText();
  const { transport } = useHoomaFrontend();
  const [mode, setMode] = useState<"stores" | "products">("stores");
  const api = useMemo(() => createGearUpApi(transport), [transport]);
  const [filters, setFilters] = useState<GearUpDiscoveryFilters>(NO_GEAR_UP_FILTERS);
  const [locations, setLocations] = useState<GearUpLocationOptions>({
    cities: [],
    houmas: [],
    truncated: false,
  });
  const [locationsFailed, setLocationsFailed] = useState(false);
  const [locationReloads, setLocationReloads] = useState(0);
  const [shops, setShops] = useState<PublicGearUpShop[]>([]);
  const nearby = useNearbyDevicePosition("You can still search by city or area.", {
    locateWhenGranted: true,
  });
  const nearbyPoint = nearby.point;
  // A meaningful new accepted position starts a new query; jitter inside ~110 m does not.
  const nearbyKey = nearbyPositionKey(nearbyPoint);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void api
      .locationOptions(filters.city, controller.signal)
      .then((options) => {
        if (controller.signal.aborted) return;
        setLocations(options);
        setLocationsFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLocationsFailed(true);
      });
    return () => controller.abort();
  }, [api, filters.city, locationReloads]);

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
  }, [api, filters, nearbyKey, mode, reloads]);

  return (
    <section className="gear-up-page">
      <PageBanner placementId="GEAR_UP_TOP" className="page-banner--gear-up" />
      <div className="hooma-lane--content">
        <header className="gear-up-header">
          <h1 className="gear-up-page__title">Gear Up</h1>
          <a className="gear-up-add-store-link" href="/athletes/gear-up/add-store">
            {t("addStoreAction")}
          </a>
        </header>
      </div>
      <div className="hooma-lane--nav">
        <AthletesHubTabs active="gear-up" />
      </div>

      <div className="hooma-lane--nav">
        <div className="gear-up-discovery-mode" role="group" aria-label={t("discoveryMode")}>
          <button
            type="button"
            className={`gear-up-discovery-mode__option${mode === "stores" ? " is-active" : ""}`}
            aria-pressed={mode === "stores"}
            onClick={() => setMode("stores")}
          >
            {t("stores")}
          </button>
          <button
            type="button"
            className={`gear-up-discovery-mode__option${mode === "products" ? " is-active" : ""}`}
            aria-pressed={mode === "products"}
            onClick={() => setMode("products")}
          >
            {t("products")}
          </button>
        </div>
      </div>

      <div className="hooma-lane--content">
        <GearUpFilters
          value={filters}
          mode={mode}
          cities={locations.cities}
          houmas={locations.houmas}
          nearbyActive={Boolean(nearbyPoint)}
          nearbyPending={nearby.pending}
          onNearbyToggle={() => {
            if (nearbyPoint) nearby.clear();
            else void nearby.locate();
          }}
          onChange={setFilters}
        />
        {locationsFailed ? (
          <p role="alert" className="gear-up-nearby-note">
            {t("locationsFailed")}{" "}
            <button
              type="button"
              className="gear-up-text-action"
              onClick={() => setLocationReloads((n) => n + 1)}
            >
              {t("retry")}
            </button>
          </p>
        ) : locations.truncated ? (
          <p className="gear-up-nearby-note">{t("locationsLimited")}</p>
        ) : null}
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
                {language === "en" ? error : t("loadShopsError")}
                {shops.length ? ` ${t("previousResults")} ` : " "}
                <button
                  type="button"
                  className="gear-up-retry"
                  onClick={() => setReloads((n) => n + 1)}
                >
                  {t("retry")}
                </button>
              </p>
            </div>
          ) : null}
          {loading && !shops.length ? (
            <div className="hooma-lane--content">
              <p className="status">{t("loadingStores")}</p>
            </div>
          ) : null}

          {shops.length ? (
            <div className="hooma-lane--content">
              <section className="gear-up-results" aria-label={t("shops")} aria-busy={loading}>
                <div className="gear-up-results__heading">
                  <h2>{t("discoverStores")}</h2>
                  <span>
                    {nearbyPoint ? t("closest") : t("foundCount", { count: shops.length })}
                  </span>
                </div>
                <div className="gear-up-shop-list">
                  {shops.map((shop) => (
                    <GearUpShopCard
                      key={shop.place.id}
                      shop={shop}
                      from={nearbyPoint}
                      onSelectSport={(sport) =>
                        setFilters((current) => filterBySport(current, sport))
                      }
                      onSelectCategory={(category) =>
                        setFilters((current) => filterByCategory(current, category))
                      }
                    />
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
                <h2>{t("noShops")}</h2>
                <p>{t("adjustStores")}</p>
                <div className="gear-up-empty-state__actions">
                  <button type="button" onClick={() => setFilters(NO_GEAR_UP_FILTERS)}>
                    {t("clearFilters")}
                  </button>
                  <a href="/athletes/gear-up/add-store">{t("addStore")}</a>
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
            onFiltersChange={setFilters}
            onClearFilters={() => setFilters(NO_GEAR_UP_FILTERS)}
          />
        </div>
      )}
    </section>
  );
}
