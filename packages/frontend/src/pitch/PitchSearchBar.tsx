import type { FormEvent } from "react";
import { ChevronDownIcon, FilterIcon } from "../ui/HoomaIcons";
import type { PitchSearchFilters } from "./pitch-search-state";

const FORMAT_LABELS: Record<string, string> = {
  FIVE_V_FIVE: "5 a side",
  SIX_V_SIX: "6 a side",
  SEVEN_V_SEVEN: "7 a side",
  EIGHT_V_EIGHT: "8 a side",
  NINE_V_NINE: "9 a side",
  TEN_V_TEN: "10 a side",
  ELEVEN_V_ELEVEN: "11 a side",
};
const SURFACE_LABELS: Record<string, string> = {
  ARTIFICIAL_TURF: "Artificial turf",
  NATURAL_GRASS: "Natural grass",
  HARD_SURFACE: "Hard surface",
  OTHER: "Other surface",
};
const ENVIRONMENT_LABELS: Record<string, string> = {
  OUTDOOR: "Outdoor",
  INDOOR: "Indoor",
  COVERED: "Covered",
};

/** Compact description of the optional filters in force; empty when only the date applies. */
export function pitchSearchSummary(filters: PitchSearchFilters): string {
  const optional = [
    filters.q,
    filters.format ? FORMAT_LABELS[filters.format] : undefined,
    filters.surfaceType ? SURFACE_LABELS[filters.surfaceType] : undefined,
    filters.environment ? ENVIRONMENT_LABELS[filters.environment] : undefined,
    filters.fromTime && filters.toTime ? `${filters.fromTime}–${filters.toTime}` : undefined,
  ].filter((part): part is string => Boolean(part));
  return optional.length ? [filters.date, ...optional].join(" · ") : "";
}

export function PitchSearchBar({
  filters,
  onSearch,
  open,
  onOpenChange,
}: {
  readonly filters: PitchSearchFilters;
  readonly onSearch: (filters: PitchSearchFilters) => void;
  /** Phone presentation only: the form is always shown from tablet width upward. */
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const summary = pitchSearchSummary(filters);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const q = value("q");
    const fromTime = value("fromTime");
    const toTime = value("toTime");
    onSearch({
      ...(q ? { q } : {}),
      ...(value("format") ? { format: value("format") as PitchSearchFilters["format"] } : {}),
      ...(value("surfaceType")
        ? { surfaceType: value("surfaceType") as PitchSearchFilters["surfaceType"] }
        : {}),
      ...(value("environment")
        ? { environment: value("environment") as PitchSearchFilters["environment"] }
        : {}),
      date: value("date"),
      ...(fromTime && toTime ? { fromTime, toTime } : {}),
    });
  }

  return (
    <div className="pitch-search-panel" data-open={open ? "true" : "false"}>
      <button
        type="button"
        className="pitch-search-toggle"
        aria-expanded={open}
        aria-controls="pitch-search-form"
        onClick={() => onOpenChange(!open)}
      >
        <FilterIcon size={22} className="pitch-search-toggle__icon" />
        <span className="pitch-search-toggle__text">
          <strong>Search &amp; filters</strong>
          <span>{summary || "Location, date, format and availability"}</span>
        </span>
        <ChevronDownIcon size={20} className="pitch-search-toggle__chevron" />
      </button>
      <form
        id="pitch-search-form"
        className="pitch-search hooma-canvas-fields"
        onSubmit={submit}
        aria-label="Search pitch availability"
      >
        <label>
          Location or Houma
          <input
            name="q"
            type="search"
            defaultValue={filters.q ?? ""}
            autoComplete="address-level2"
          />
        </label>
        <label>
          Format
          <select name="format" defaultValue={filters.format ?? ""}>
            <option value="">Any format</option>
            <option value="FIVE_V_FIVE">5 a side</option>
            <option value="SIX_V_SIX">6 a side</option>
            <option value="SEVEN_V_SEVEN">7 a side</option>
            <option value="EIGHT_V_EIGHT">8 a side</option>
            <option value="NINE_V_NINE">9 a side</option>
            <option value="TEN_V_TEN">10 a side</option>
            <option value="ELEVEN_V_ELEVEN">11 a side</option>
          </select>
        </label>
        <label>
          Date
          <input name="date" type="date" required defaultValue={filters.date} />
        </label>
        <label>
          From
          <input name="fromTime" type="time" defaultValue={filters.fromTime ?? ""} />
        </label>
        <label>
          To
          <input name="toTime" type="time" defaultValue={filters.toTime ?? ""} />
        </label>
        <label>
          Surface
          <select name="surfaceType" defaultValue={filters.surfaceType ?? ""}>
            <option value="">Any surface</option>
            <option value="ARTIFICIAL_TURF">Artificial turf</option>
            <option value="NATURAL_GRASS">Natural grass</option>
            <option value="HARD_SURFACE">Hard surface</option>
            <option value="OTHER">Other</option>
          </select>
        </label>
        <label>
          Environment
          <select name="environment" defaultValue={filters.environment ?? ""}>
            <option value="">Any environment</option>
            <option value="OUTDOOR">Outdoor</option>
            <option value="INDOOR">Indoor</option>
            <option value="COVERED">Covered</option>
          </select>
        </label>
        <button type="submit" className="pitch-search__submit">
          Find available fields
        </button>
      </form>
    </div>
  );
}
