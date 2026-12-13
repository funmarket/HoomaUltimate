import { useId, useState } from "react";
import { ATHLETES_SPORTS, type AthletesSport } from "@hooma/contracts/athletes";
import {
  GEAR_UP_GEAR_CATEGORIES,
  GEAR_UP_PRODUCT_CATEGORIES,
  GEAR_UP_PRODUCT_CATEGORY_LABELS,
  GEAR_UP_SPORTSWEAR_CATEGORIES,
  type GearUpOfferType,
  type GearUpProductCategory,
} from "@hooma/contracts/gear-up";
import type { PlaceSubmissionOrigin } from "@hooma/contracts/places";
import { SearchIcon, FilterIcon } from "../help/HelpIcons";
import { GEAR_UP_SPORT_LABELS } from "./presentation";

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
    <section className="gear-up-filters" aria-label="Gear Up filters">
      <div className="gear-up-filters__search-row">
        <label className="gear-up-search">
          <span className="gear-up-visually-hidden">Search Gear Up</span>
          <SearchIcon className="gear-up-search__icon" />
          <input
            type="search"
            value={value.query}
            onChange={(event) => onChange({ ...value, query: event.target.value })}
            placeholder={mode === "stores" ? "Search stores" : "Search products or shops"}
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
          Filters{advancedCount ? ` (${advancedCount})` : ""}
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
          {nearbyPending ? "Locating…" : "Nearby"}
        </button>
        <label className="gear-up-quick-control">
          <span className="gear-up-visually-hidden">Shopping category</span>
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
            <option value="">All gear</option>
            <option value="SPORTSWEAR">Sportswear</option>
            <option value="GEAR">Gear</option>
          </select>
        </label>
        <label className="gear-up-quick-control">
          <span className="gear-up-visually-hidden">Sport</span>
          <select
            value={value.sport ?? ""}
            onChange={(event) =>
              onChange({ ...value, sport: (event.target.value || null) as AthletesSport | null })
            }
          >
            <option value="">All sports</option>
            {ATHLETES_SPORTS.map((sport) => (
              <option key={sport} value={sport}>
                {GEAR_UP_SPORT_LABELS[sport]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {open ? (
        <div id={panelId} className="gear-up-filters__panel">
          {mode === "stores" ? (
            <fieldset className="gear-up-filter-group">
              <legend>Who added the place?</legend>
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
                    {source === "OWNER" ? "By Owner" : "FanHub"}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : (
            <fieldset className="gear-up-filter-group">
              <legend>Product type</legend>
              <div className="gear-up-filter-row">
                <button
                  type="button"
                  className={chipClass(value.featured)}
                  aria-pressed={value.featured}
                  onClick={() => onChange({ ...value, featured: !value.featured })}
                >
                  Featured
                </button>
              </div>
            </fieldset>
          )}

          <div className="gear-up-location-filters">
            <label>
              <span>City</span>
              <select
                value={value.city}
                onChange={(event) => onChange({ ...value, city: event.target.value, houma: "" })}
              >
                <option value="">All cities</option>
                {cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Houma</span>
              <select
                value={value.houma}
                onChange={(event) => onChange({ ...value, houma: event.target.value })}
              >
                <option value="">All Houmas</option>
                {houmas.map((houma) => (
                  <option key={houma} value={houma}>
                    {houma}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <fieldset className="gear-up-filter-group">
            <legend>Category</legend>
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
                  {GEAR_UP_PRODUCT_CATEGORY_LABELS[category]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      ) : null}
    </section>
  );
}
