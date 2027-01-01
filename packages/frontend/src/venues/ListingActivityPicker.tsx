import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_ACTIVITY_CATEGORIES,
  venueSearchTerm,
  type VenueKind,
  type VenueActivityDefinition,
} from "@hooma/contracts/venues";
import { Search, Menu, ChevronRight, Plus } from "lucide-react";
import { venueCategoryIcon } from "./venue-category-icons";
import { useState } from "react";
import { VenueAnswer } from "./VenueAnswer";
import { useVenuesText } from "./use-venues-text";
const popular: Record<VenueKind, readonly string[]> = {
  RENTAL: ["Padel", "Tennis", "Swimming", "Basketball"],
  GYM: ["Commercial Gym", "HYROX", "CrossFit", "Climbing"],
  CLASS: ["Vinyasa Yoga", "Tennis Lesson", "Surf Lesson", "Aqua Zumba"],
};
export function ListingActivityPicker({
  kind,
  value,
  customName,
  onSelect,
}: {
  kind: VenueKind;
  value: string;
  customName?: string | undefined;
  onSelect: (value: string, definition?: VenueActivityDefinition) => void;
}) {
  const { t, catalogue } = useVenuesText();
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const allItems = VENUE_ACTIVITY_CATALOG.filter(
    (item) => item.kind === kind && !item.gymProgramOnly,
  );
  const term = venueSearchTerm(query);
  const matches = allItems.filter((item) =>
    [item.label, catalogue(item.label), ...(item.aliases ?? [])].some((label) =>
      venueSearchTerm(label).includes(term),
    ),
  );
  const selected = allItems.find((item) => item.id === value);
  const shortlist = [
    ...new Map(
      [
        selected,
        ...popular[kind].map((label) => allItems.find((item) => item.label === label)),
        ...allItems,
      ]
        .filter((item): item is VenueActivityDefinition => Boolean(item))
        .map((item) => [item.id, item]),
    ).values(),
  ].slice(0, 4);
  function answer(item: VenueActivityDefinition) {
    const Icon = venueCategoryIcon(item.category);
    return (
      <VenueAnswer
        key={item.id}
        icon={<Icon size={22} />}
        selected={value === item.id}
        description={item.note ? catalogue(item.note) : undefined}
        onClick={() => {
          onSelect(item.id, item);
          setAll(false);
          setQuery("");
        }}
      >
        {catalogue(item.label)}
      </VenueAnswer>
    );
  }
  if (value === "custom")
    return (
      <>
        <div className="venues-review__summary">
          <strong>{customName || t("customActivity")}</strong>
          <p>{t("customActivityNote")}</p>
        </div>
        <button
          type="button"
          className="venue-prototype-outline"
          onClick={() => {
            onSelect("");
            setAll(false);
          }}
        >
          <Menu size={19} />
          {t("chooseCatalogActivity")}
        </button>
      </>
    );
  return (
    <>
      <label className="venue-activity-search">
        <Search size={19} />
        <input
          type="search"
          aria-label={t("findActivity")}
          placeholder={t("searchActivitiesHint")}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
      </label>
      {all ? (
        <div className="venue-activity-categories">
          {Object.entries(VENUE_ACTIVITY_CATEGORIES).map(([id, label]) => {
            const rows = matches.filter((item) => item.category === id);
            return rows.length ? (
              <section key={id}>
                <h3>{catalogue(label)}</h3>
                {rows.map(answer)}
              </section>
            ) : null;
          })}
        </div>
      ) : (
        <div className="venue-activity-shortlist">
          {(term ? matches.slice(0, 12) : shortlist).map(answer)}
        </div>
      )}
      {term && !matches.length ? <p>{t("noActivityMatches")}</p> : null}
      <button
        type="button"
        className="venue-prototype-outline venue-activity-all"
        onClick={() => setAll(!all)}
      >
        <Menu size={19} />
        {t(all ? "shortlistActivities" : "allActivities")}
        <ChevronRight size={19} />
      </button>
      <button
        type="button"
        className="venue-prototype-outline venue-activity-all"
        onClick={() => onSelect("custom")}
      >
        <Plus size={19} />
        {t("otherCustomActivity")}
      </button>
      <input
        className="venues-validity"
        required
        tabIndex={-1}
        aria-label={t("activity")}
        value={value}
        onChange={() => undefined}
      />
    </>
  );
}
