import { usePitchText } from "./use-pitch-text";
import type { FormEvent } from "react";
import { ChevronDownIcon, FilterIcon } from "../ui/HoomaIcons";
import {
  PITCH_ENVIRONMENT_OPTIONS,
  PITCH_FORMAT_OPTIONS,
  PITCH_SURFACE_OPTIONS,
  pitchEnvironmentLabel,
  pitchFormatLabel,
  pitchSurfaceLabel,
} from "./pitch-resource-labels";
import type { PitchSearchFilters } from "./pitch-search-state";

/** Compact description of the optional filters in force; empty when only the date applies. */
export function pitchSearchSummary(
  filters: PitchSearchFilters,
  t?: ReturnType<typeof usePitchText>["t"],
): string {
  const optional = [
    filters.q,
    filters.format ? pitchFormatLabel(filters.format) : undefined,
    filters.surfaceType
      ? (t?.(filters.surfaceType) ?? pitchSurfaceLabel(filters.surfaceType))
      : undefined,
    filters.environment
      ? (t?.(filters.environment) ?? pitchEnvironmentLabel(filters.environment))
      : undefined,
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
  const { t } = usePitchText();
  const summary = pitchSearchSummary(filters, t);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const q = value("q");
    const fromTime = value("fromTime");
    const toTime = value("toTime");
    onSearch({
      ...(q ? { q } : {}),
      ...(filters.submissionOrigin ? { submissionOrigin: filters.submissionOrigin } : {}),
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
          <strong>{t("searchFilters")}</strong>
          <span>{summary || t("searchHint")}</span>
        </span>
        <ChevronDownIcon size={20} className="pitch-search-toggle__chevron" />
      </button>
      <form
        id="pitch-search-form"
        className="pitch-search hooma-canvas-fields"
        onSubmit={submit}
        aria-label={t("searchForm")}
      >
        <label>
          {t("location")}
          <input
            name="q"
            type="search"
            defaultValue={filters.q ?? ""}
            autoComplete="address-level2"
          />
        </label>
        <label>
          {t("format")}
          <select name="format" defaultValue={filters.format ?? ""}>
            <option value="">{t("anyFormat")}</option>
            {PITCH_FORMAT_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("date")}
          <input name="date" type="date" required defaultValue={filters.date} />
        </label>
        <label>
          {t("from")}
          <input name="fromTime" type="time" defaultValue={filters.fromTime ?? ""} />
        </label>
        <label>
          {t("to")}
          <input name="toTime" type="time" defaultValue={filters.toTime ?? ""} />
        </label>
        <label>
          {t("surface")}
          <select name="surfaceType" defaultValue={filters.surfaceType ?? ""}>
            <option value="">{t("anySurface")}</option>
            {PITCH_SURFACE_OPTIONS.map(([value]) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("environment")}
          <select name="environment" defaultValue={filters.environment ?? ""}>
            <option value="">{t("anyEnvironment")}</option>
            {PITCH_ENVIRONMENT_OPTIONS.map(([value]) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="pitch-search__submit">
          {t("findFields")}
        </button>
      </form>
    </div>
  );
}
