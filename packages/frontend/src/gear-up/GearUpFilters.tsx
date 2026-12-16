import { useAthletesText } from "../athletes/use-athletes-text";
import { useId, useState } from "react";
import { ATHLETES_SPORTS, type AthletesSport } from "@hooma/contracts/athletes";
import {
  GEAR_UP_GEAR_CATEGORIES,
  GEAR_UP_PRODUCT_CATEGORIES,
  GEAR_UP_SPORTSWEAR_CATEGORIES,
  type GearUpOfferType,
  type GearUpProductCategory,
} from "@hooma/contracts/gear-up";
import type { PlaceSubmissionOrigin } from "@hooma/contracts/places";
import { SearchIcon, FilterIcon } from "../help/HelpIcons";

/** One discovery state shared by Stores and Products. */
export interface GearUpDiscoveryFilters {
  readonly query: string;
  readonly source: PlaceSubmissionOrigin | null;
  readonly offer: GearUpOfferType | null;
  readonly sport: AthletesSport | null;
  readonly category: GearUpProductCategory | null;
  readonly city: string;
  readonly houma: string;
  readonly featured: boolean;
}

export const NO_GEAR_UP_FILTERS: GearUpDiscoveryFilters = {
  query: "",
  source: null,
  offer: null,
  sport: null,
  category: null,
  city: "",
  houma: "",
  featured: false,
};

function categoriesForOffer(offer: GearUpOfferType | null): readonly GearUpProductCategory[] {
  if (offer === "SPORTSWEAR") return GEAR_UP_SPORTSWEAR_CATEGORIES;
  if (offer === "GEAR") return GEAR_UP_GEAR_CATEGORIES;
  return GEAR_UP_PRODUCT_CATEGORIES;
}

/** Sport label tapped on a card: the same single-sport filter the sport selector sets. */
export function filterBySport(value: GearUpDiscoveryFilters, sport: AthletesSport) {
  return { ...value, sport } satisfies GearUpDiscoveryFilters;
}

/** Category label tapped on a card; an offer filter that cannot contain it is released. */
export function filterByCategory(value: GearUpDiscoveryFilters, category: GearUpProductCategory) {
  const offer = categoriesForOffer(value.offer).includes(category) ? value.offer : null;
  return { ...value, category, offer } satisfies GearUpDiscoveryFilters;
}

function chipClass(selected: boolean): string {
  return selected ? "gear-up-chip is-active" : "gear-up-chip";
}

/**
 * Compact discovery controls: search with a Filters toggle, quick Nearby / shopping category /
 * sport controls, and the remaining filters in an expandable panel.
 */
export function GearUpFilters({
  value,
  mode,
  cities,
  houmas,
  nearbyActive,
  nearbyPending,
  onNearbyToggle,
  onChange,
}: {
  readonly value: GearUpDiscoveryFilters;
  readonly mode: "stores" | "products";
  readonly cities: readonly string[];
  readonly houmas: readonly string[];
  readonly nearbyActive: boolean;
  readonly nearbyPending: boolean;
  readonly onNearbyToggle: () => void;
  readonly onChange: (next: GearUpDiscoveryFilters) => void;
}) {
  const { t } = useAthletesText();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const categories = categoriesForOffer(value.offer);
  const advancedCount =
    (mode === "stores" && value.source ? 1 : 0) +
    (value.city ? 1 : 0) +
    (value.houma ? 1 : 0) +
    (value.category ? 1 : 0) +
    (mode === "products" && value.featured ? 1 : 0);

  return (
    <section className="gear-up-filters" aria-label={t("gearFilters")}>
      <div className="gear-up-filters__search-row">
        <label className="gear-up-search">
          <span className="gear-up-visually-hidden">{t("searchGear")}</span>
          <SearchIcon className="gear-up-search__icon" />
          <input
            type="search"
            value={value.query}
            onChange={(event) => onChange({ ...value, query: event.target.value })}
            placeholder={mode === "stores" ? t("searchStores") : t("searchProducts")}
          />
        </label>
        <button
          type="button"
          className="gear-up-filters__toggle hooma-outline-control"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
        >
          <FilterIcon />
          {t("filters")}
          {advancedCount ? ` (${advancedCount})` : ""}
        </button>
      </div>

      <div className="gear-up-filters__quick">
        <button
          type="button"
          className={`gear-up-quick-control gear-up-quick-control--nearby${nearbyActive ? " is-active" : ""}`}
          aria-pressed={nearbyActive}
          disabled={nearbyPending}
          onClick={onNearbyToggle}
        >
          {nearbyPending ? t("locating") : t("nearby")}
        </button>
        <label className="gear-up-quick-control">
          <span className="gear-up-visually-hidden">{t("shopCategory")}</span>
          <select
            value={value.offer ?? ""}
            onChange={(event) =>
              onChange({
                ...value,
                offer: (event.target.value || null) as GearUpOfferType | null,
                category: null,
              })
            }
          >
            <option value="">{t("allGear")}</option>
            <option value="SPORTSWEAR">{t("sportswear")}</option>
            <option value="GEAR">{t("gear")}</option>
          </select>
        </label>
        <label className="gear-up-quick-control">
          <span className="gear-up-visually-hidden">{t("sport")}</span>
          <select
            value={value.sport ?? ""}
            onChange={(event) =>
              onChange({ ...value, sport: (event.target.value || null) as AthletesSport | null })
            }
          >
            <option value="">{t("allSports")}</option>
            {ATHLETES_SPORTS.map((sport) => (
              <option key={sport} value={sport}>
                {t(`sport${sport}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {open ? (
        <div id={panelId} className="gear-up-filters__panel">
          {mode === "stores" ? (
            <fieldset className="gear-up-filter-group">
              <legend>{t("addedBy")}</legend>
              <div className="gear-up-filter-row">
                {(["OWNER", "FANHUB"] as const).map((source) => (
                  <button
                    type="button"
                    key={source}
                    className={chipClass(value.source === source)}
                    aria-pressed={value.source === source}
                    onClick={() =>
                      onChange({ ...value, source: value.source === source ? null : source })
                    }
                  >
                    {source === "OWNER" ? t("byOwner") : "FanHub"}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : (
            <fieldset className="gear-up-filter-group">
              <legend>{t("productType")}</legend>
              <div className="gear-up-filter-row">
                <button
                  type="button"
                  className={chipClass(value.featured)}
                  aria-pressed={value.featured}
                  onClick={() => onChange({ ...value, featured: !value.featured })}
                >
                  {t("featured")}
                </button>
              </div>
            </fieldset>
          )}

          <div className="gear-up-location-filters">
            <label>
              <span>{t("city")}</span>
              <select
                value={value.city}
                onChange={(event) => onChange({ ...value, city: event.target.value, houma: "" })}
              >
                <option value="">{t("allCities")}</option>
                {cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("houma")}</span>
              <select
                value={value.houma}
                onChange={(event) => onChange({ ...value, houma: event.target.value })}
              >
                <option value="">{t("allHoumas")}</option>
                {houmas.map((houma) => (
                  <option key={houma} value={houma}>
                    {houma}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <fieldset className="gear-up-filter-group">
            <legend>{t("category")}</legend>
            <div className="gear-up-filter-rail">
              {categories.map((category) => (
                <button
                  type="button"
                  key={category}
                  className={chipClass(value.category === category)}
                  aria-pressed={value.category === category}
                  onClick={() =>
                    onChange({ ...value, category: value.category === category ? null : category })
                  }
                >
                  {t(`category${category}`)}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      ) : null}
    </section>
  );
}
