import type { CommunityTranslator } from "../communities/use-community-text";
import { useId, useState } from "react";
import type { HelpTaxonomyResponse } from "@hooma/contracts/help-taxonomy";
import { FilterIcon, SearchIcon } from "../help/HelpIcons";
import type { RequestsListQuery } from "./api";

const FIELD_CLASS = "request-field__control";

export function RequestTaxonomyFilters({
  taxonomy,
  value,
  onChange,
  sportOnly = false,
  collapsible = false,
  translate,
}: {
  readonly translate?: CommunityTranslator | undefined;
  readonly taxonomy: HelpTaxonomyResponse;
  readonly value: RequestsListQuery;
  readonly onChange: (next: RequestsListQuery) => void;
  readonly sportOnly?: boolean;
  readonly collapsible?: boolean;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterPanelId = useId();
  const root = sportOnly ? "SPORT" : value.requestType;
  const selectedSport =
    root === "SPORT" ? taxonomy.sports.find((entry) => entry.sport === value.sport) : undefined;
  const subcategories =
    root === "COMMUNITY" ? taxonomy.community.subcategories : (selectedSport?.subcategories ?? []);
  const selectedSubcategory = subcategories.find((entry) => entry.id === value.subcategoryId);

  function patch(change: Partial<RequestsListQuery>) {
    onChange({ ...value, ...change });
  }

  function selectRoot(nextRoot?: "SPORT" | "COMMUNITY") {
    if (sportOnly || root === nextRoot) return;
    patch({
      requestType: nextRoot,
      sport: undefined,
      subcategoryId: undefined,
      needId: undefined,
    });
  }

  function selectQuick(valueId?: string) {
    if (!root) return;
    if (root === "SPORT") {
      patch({
        requestType: "SPORT",
        sport: valueId as RequestsListQuery["sport"],
        subcategoryId: undefined,
        needId: undefined,
      });
      return;
    }
    patch({ subcategoryId: valueId, needId: undefined });
  }

  const quickOptions = root
    ? root === "SPORT"
      ? taxonomy.sports.map((entry) => ({ id: entry.sport, label: entry.label }))
      : taxonomy.community.subcategories.map((entry) => ({ id: entry.id, label: entry.label }))
    : [];
  const quickValue = root === "SPORT" ? value.sport : value.subcategoryId;
  const advancedCount = [value.subcategoryId, value.needId, value.city, value.houma].filter(
    Boolean,
  ).length;

  return (
    <section
      className="request-discovery"
      aria-label={translate?.("requestDiscovery") ?? "Request discovery"}
    >
      {sportOnly ? null : (
        <div
          className="request-root-switch"
          aria-label={translate?.("requestType") ?? "Request type"}
        >
          <button type="button" aria-pressed={!root} onClick={() => selectRoot()}>
            {translate?.("allRequests") ?? "All Requests"}
          </button>
          <button type="button" aria-pressed={root === "SPORT"} onClick={() => selectRoot("SPORT")}>
            {translate?.("sport") ?? "Sport"}
          </button>
          <button
            type="button"
            aria-pressed={root === "COMMUNITY"}
            onClick={() => selectRoot("COMMUNITY")}
          >
            {translate?.("community") ?? "Community"}
          </button>
        </div>
      )}

      <div className="request-search-row">
        <label className="request-search">
          <span className="sr-only">{translate?.("searchRequests") ?? "Search Requests"}</span>
          <SearchIcon className="request-search__icon" />
          <input
            className={FIELD_CLASS}
            type="search"
            value={value.q ?? ""}
            placeholder={translate?.("searchPlaceholder") ?? "Search requests…"}
            onChange={(event) => patch({ q: event.target.value || undefined })}
          />
        </label>
        {collapsible ? (
          <button
            type="button"
            className="request-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls={filterPanelId}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <FilterIcon /> {translate?.("filters") ?? "Filters"}
            {advancedCount ? ` (${advancedCount})` : ""}
          </button>
        ) : null}
      </div>

      {root ? (
        <div
          className="request-quick-rail"
          aria-label={
            root === "SPORT"
              ? (translate?.("sportCategories") ?? "Sport categories")
              : (translate?.("communityCategories") ?? "Community categories")
          }
        >
          <button
            type="button"
            className={!quickValue ? "is-active" : undefined}
            aria-pressed={!quickValue}
            onClick={() => selectQuick()}
          >
            {translate?.("all") ?? "All"}
          </button>
          {quickOptions.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={quickValue === entry.id ? "is-active" : undefined}
              aria-pressed={quickValue === entry.id}
              onClick={() => selectQuick(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
      ) : null}

      <div
        id={filterPanelId}
        className={`request-filters${collapsible ? " request-filters--collapsible" : " panel"}`}
        aria-label={translate?.("requestFilters") ?? "Request filters"}
        hidden={collapsible && !filtersOpen}
      >
        {!collapsible ? (
          <div className="request-filters__heading">
            <FilterIcon />
            <h2>{translate?.("findNeed") ?? "Find a need"}</h2>
          </div>
        ) : null}
        <div className="request-filters__fields">
          <div className="request-field">
            <label className="request-field__label" htmlFor="request-filter-subcategory">
              {translate?.("category") ?? "Category"}
            </label>
            <select
              id="request-filter-subcategory"
              className={FIELD_CLASS}
              value={value.subcategoryId ?? ""}
              disabled={!root || (root === "SPORT" && !selectedSport)}
              onChange={(event) =>
                patch({ subcategoryId: event.target.value || undefined, needId: undefined })
              }
            >
              <option value="">{translate?.("allCategories") ?? "All categories"}</option>
              {subcategories.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>
          <div className="request-field">
            <label className="request-field__label" htmlFor="request-filter-need">
              {translate?.("specificNeed") ?? "Specific need"}
            </label>
            <select
              id="request-filter-need"
              className={FIELD_CLASS}
              value={value.needId ?? ""}
              disabled={!selectedSubcategory}
              onChange={(event) => patch({ needId: event.target.value || undefined })}
            >
              <option value="">{translate?.("allNeeds") ?? "All needs"}</option>
              {(selectedSubcategory?.needs ?? []).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>
          <div className="request-field">
            <label className="request-field__label" htmlFor="request-filter-city">
              {translate?.("city") ?? "City"}
            </label>
            <input
              id="request-filter-city"
              className={FIELD_CLASS}
              value={value.city ?? ""}
              onChange={(event) => patch({ city: event.target.value || undefined })}
            />
          </div>
          <div className="request-field">
            <label className="request-field__label" htmlFor="request-filter-houma">
              {translate?.("houma") ?? "Houma"}
            </label>
            <input
              id="request-filter-houma"
              className={FIELD_CLASS}
              value={value.houma ?? ""}
              onChange={(event) => patch({ houma: event.target.value || undefined })}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
