import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_ACTIVITY_CATEGORIES,
  venueSearchTerm,
  type VenueBrowseQuery,
} from "@hooma/contracts/venues";
import { lazyWithReload } from "@hooma/ui/lazy";
import { CalendarDays, Dumbbell, Map, Plus, Search, Ticket } from "lucide-react";
import { Suspense, useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useVenuesApi } from "./api";
import { kindTitle, venueKinds } from "./venue-catalogue";
import { venueNewPath, venueOwnerPath } from "./venue-paths";
import { venueError } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueDetailSheet } from "./VenueDetailPage";
import { VenueCard } from "./VenueCard";
import { VenueFeedback, VenueFrame, useVenueSharedText } from "./VenueFrame";

const VenueDiscoveryMap = lazyWithReload(() =>
  import("./VenueDiscoveryMap").then((module) => ({ default: module.VenueDiscoveryMap })),
);

const Icons = { RENTAL: Ticket, GYM: Dumbbell, CLASS: CalendarDays };

function VenuesDirectory({
  query,
  onOpen,
}: {
  readonly query: VenueBrowseQuery;
  readonly onOpen: (id: string) => void;
}) {
  const { t, language } = useVenuesText();
  const api = useVenuesApi();
  const read = useCallback((signal: AbortSignal) => api.browse(query, signal), [api, query]);
  const results = useVenueRead(read);
  const [extra, setExtra] = useState<Awaited<ReturnType<typeof api.browse>> | null>(null);
  const [morePending, setMorePending] = useState(false);
  const [moreError, setMoreError] = useState<unknown>();
  const [showMap, setShowMap] = useState(false);
  const cursor = extra ? extra.nextCursor : results.value?.nextCursor;
  const listings = [...(results.value?.listings ?? []), ...(extra?.listings ?? [])];

  async function more() {
    if (!cursor || morePending) return;
    setMorePending(true);
    setMoreError(undefined);
    try {
      const next = await api.browse({ ...query, after: cursor });
      setExtra((previous) => ({
        listings: [...(previous?.listings ?? []), ...next.listings],
        nextCursor: next.nextCursor,
      }));
    } catch (reason) {
      setMoreError(reason);
    } finally {
      setMorePending(false);
    }
  }

  return (
    <section className="venues-results" aria-labelledby="venues-results">
      <div className="venues-row">
        <h2 id="venues-results">
          {t(
            query.kind === "GYM" ? "findGym" : query.kind === "CLASS" ? "findClass" : "findRental",
          )}
        </h2>
        {results.value ? (
          <>
            <small className="venues-muted" aria-live="polite">
              {new Intl.NumberFormat(language).format(listings.length)}
            </small>
            {listings.length ? (
              <button
                type="button"
                className="hooma-touch-action"
                aria-pressed={showMap}
                onClick={() => setShowMap(!showMap)}
              >
                <Map size={16} aria-hidden="true" />
                {t(showMap ? "list" : "map")}
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      <VenueFeedback
        loading={results.loading}
        error={results.error ? venueError(results.error, t, "readError") : undefined}
        retry={results.retry}
      />
      {results.value && !listings.length ? <p>{t("empty")}</p> : null}
      {showMap ? (
        <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <VenueDiscoveryMap listings={listings} onOpen={onOpen} />
        </Suspense>
      ) : (
        <div className="venues-grid">
          {listings.map((listing) => (
            <VenueCard key={listing.id} listing={listing} onOpen={onOpen} />
          ))}
        </div>
      )}
      {moreError ? <VenueFeedback error={venueError(moreError, t, "readError")} /> : null}
      {cursor ? (
        <button
          className="hooma-touch-action"
          type="button"
          onClick={() => void more()}
          disabled={morePending}
        >
          {t(morePending ? "loading" : "more")}
        </button>
      ) : null}
    </section>
  );
}

export function VenuesDirectoryPage() {
  useVenueSharedText("athletes");
  const { t, catalogue } = useVenuesText();
  const [params, setParams] = useSearchParams();
  const detailId = params.get("detail");
  const kind = venueKinds.find((value) => value === params.get("kind")) ?? "RENTAL";
  const group = Object.keys(VENUE_ACTIVITY_CATEGORIES).find(
    (value) => value === params.get("category"),
  );
  const activities = VENUE_ACTIVITY_CATALOG.filter(
    (entry) => entry.kind === kind && (!entry.gymProgramOnly || entry.gymProgram),
  );
  const activity = activities.find((entry) => entry.id === params.get("activityId"));
  const query = params.get("q")?.trim().slice(0, 160) || undefined;
  const [search, setSearch] = useState(query ?? "");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const hasFilters = Boolean(group || activity || query);
  const browse = useMemo<VenueBrowseQuery>(
    () => ({
      kind,
      ...(group ? { category: group as keyof typeof VENUE_ACTIVITY_CATEGORIES } : {}),
      ...(activity ? { activityId: activity.id } : {}),
      ...(query
        ? {
            q: query,
            localizedMatches: VENUE_ACTIVITY_CATALOG.filter(({ label }) =>
              venueSearchTerm(catalogue(label)).includes(venueSearchTerm(query)),
            )
              .slice(0, 64)
              .map(({ id }) => id),
          }
        : {}),
    }),
    [kind, group, activity, query, catalogue],
  );
  const changes = (values: Record<string, string | undefined>, replace = false) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace },
    );
  function searchFor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    changes({ q: search.trim() });
    filterToggle.current?.focus({ preventScroll: true });
    setFiltersOpen(false);
  }

  return (
    <VenueFrame title={t("title")} hub>
      <div className="venues-actions">
        <Link to={`${venueOwnerPath}?view=bookings`} className="venues-secondary">
          <CalendarDays size={18} aria-hidden="true" />
          {t("myBookings")}
        </Link>
        <Link to={venueNewPath} className="venues-primary">
          <Plus size={20} aria-hidden="true" />
          {t("add")}
        </Link>
      </div>
      <form className="venues-search" onSubmit={searchFor}>
        <div className="venues-search__bar">
          <div className="venues-segments" aria-label={t("listingType")}>
            {venueKinds.map((type) => {
              const Icon = Icons[type];
              return (
                <button
                  type="button"
                  key={type}
                  aria-pressed={kind === type}
                  className="hooma-touch-action"
                  onClick={() =>
                    changes({ kind: type, category: undefined, activityId: undefined })
                  }
                >
                  <Icon aria-hidden="true" size={16} />
                  {kindTitle(type, t)}
                </button>
              );
            })}
          </div>
          <button
            ref={filterToggle}
            type="button"
            className="hooma-touch-action venues-search__toggle"
            aria-label={t("applySearch")}
            aria-expanded={filtersOpen}
            aria-controls="venues-discovery-filters"
            data-filtered={hasFilters}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <Search size={20} aria-hidden="true" />
          </button>
        </div>
        <div id="venues-discovery-filters" className="venues-search__panel" hidden={!filtersOpen}>
          <div className="venues-search__input">
            <div className="hooma-touch-field venues-search__field">
              <input
                type="search"
                aria-label={t("search")}
                placeholder={t("search")}
                maxLength={160}
                value={search}
                onChange={(event) => {
                  setSearch(event.currentTarget.value);
                  if (!event.currentTarget.value && query) changes({ q: undefined }, true);
                }}
              />
            </div>
            <button type="submit" className="hooma-touch-action hooma-touch-action--primary">
              {t("applySearch")}
            </button>
          </div>
          <div className="venues-filters">
            <label className="hooma-touch-field">
              {t("category")}
              <select
                value={group ?? ""}
                onChange={(event) =>
                  changes({ category: event.currentTarget.value, activityId: undefined })
                }
              >
                <option value="">{t("allCategories")}</option>
                {Object.entries(VENUE_ACTIVITY_CATEGORIES)
                  .filter(([id]) => activities.some(({ category }) => id === category))
                  .map(([id, label]) => (
                    <option key={id} value={id}>
                      {catalogue(label)}
                    </option>
                  ))}
              </select>
            </label>
            {group ? (
              <label className="hooma-touch-field">
                {t("activity")}
                <select
                  value={activity?.id ?? ""}
                  onChange={(event) => changes({ activityId: event.currentTarget.value })}
                >
                  <option value="">{t("allActivities")}</option>
                  {activities
                    .filter(({ category }) => category === group)
                    .map(({ id, label }) => (
                      <option key={id} value={id}>
                        {catalogue(label)}
                      </option>
                    ))}
                </select>
              </label>
            ) : null}
          </div>
        </div>
      </form>
      <VenuesDirectory
        key={JSON.stringify(browse)}
        query={browse}
        onOpen={(id) => changes({ detail: id })}
      />
      {detailId ? (
        <VenueDetailSheet
          key={detailId}
          listingId={detailId}
          onClose={() => changes({ detail: undefined }, true)}
        />
      ) : null}
    </VenueFrame>
  );
}
