import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_ACTIVITY_CATEGORIES,
  venueSearchTerm,
  type VenueBrowseQuery,
} from "@hooma/contracts/venues";
import { lazyWithReload } from "@hooma/ui/lazy";
import { CalendarDays, Dumbbell, Map, Plus, Search, Ticket } from "lucide-react";
import {
  Suspense,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useVenuesApi } from "./api";
import { kindTitle, venueKinds } from "./venue-catalogue";
import { resolveVenueDirectoryFilters } from "./venue-directory-filters";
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
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const read = useCallback((signal: AbortSignal) => api.browse(query, signal), [api, query]);
  const results = useVenueRead(read);
  type Page = Awaited<ReturnType<typeof api.browse>>;
  const [pagination, setPagination] = useState<{
    base: Page;
    extra?: Page;
    pending: boolean;
    error?: unknown;
  }>();
  const [showMap, setShowMap] = useState(false);
  const activeMore = useRef<AbortController | null>(null);
  const base = results.value;
  const currentPage = pagination?.base === base ? pagination : undefined;
  const listings = useMemo(
    () => [...(base?.listings ?? []), ...(currentPage?.extra?.listings ?? [])],
    [base, currentPage?.extra],
  );
  const cursor = base
    ? currentPage?.extra
      ? currentPage.extra.nextCursor
      : base.nextCursor
    : null;

  // Retain the last successfully rendered cards during a query transition. They are inert
  // until the new result arrives; no stale count, cursor or action is presented as current.
  const previousListings = useRef<readonly Page["listings"][number][]>([]);
  useLayoutEffect(() => {
    if (base) previousListings.current = listings;
  }, [base, listings]);
  const updating = results.loading && previousListings.current.length > 0;
  const displayed = updating ? previousListings.current : listings;

  useLayoutEffect(
    () => () => {
      activeMore.current?.abort();
      activeMore.current = null;
    },
    [base],
  );

  async function more() {
    if (!base || !cursor || activeMore.current) return;
    const controller = new AbortController();
    activeMore.current = controller;
    const extra = currentPage?.extra;
    setPagination({ base, ...(extra ? { extra } : {}), pending: true });
    try {
      const next = await api.browse({ ...query, after: cursor }, controller.signal);
      if (controller.signal.aborted || activeMore.current !== controller) return;
      setPagination({
        base,
        extra: {
          listings: [...(extra?.listings ?? []), ...next.listings],
          nextCursor: next.nextCursor,
        },
        pending: false,
      });
    } catch (error) {
      if (!controller.signal.aborted && activeMore.current === controller) {
        setPagination({ base, ...(extra ? { extra } : {}), pending: false, error });
      }
    } finally {
      if (activeMore.current === controller) activeMore.current = null;
    }
  }

  return (
    <section
      className="venues-results"
      aria-labelledby="venues-results"
      aria-busy={results.loading}
    >
      <div className="venues-row">
        <h2 id="venues-results">
          {t(
            query.kind === "GYM" ? "findGym" : query.kind === "CLASS" ? "findClass" : "findRental",
          )}
        </h2>
        {results.value || updating ? (
          <>
            <small className="venues-muted" aria-live="polite">
              {updating ? t("loading") : t("listingCount", { count: listings.length })}
            </small>
            {displayed.length ? (
              <button
                type="button"
                className="venues-secondary"
                aria-pressed={showMap}
                disabled={updating}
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
        loading={results.loading && !updating}
        error={results.error ? venueError(results.error, t, "readError") : undefined}
        retry={results.retry}
      />
      {results.value && !listings.length ? <p>{t("empty")}</p> : null}
      <div inert={updating}>
        {showMap ? (
          <Suspense fallback={<p role="status">{t("loading")}</p>}>
            <VenueDiscoveryMap listings={displayed} onOpen={onOpen} />
          </Suspense>
        ) : (
          <div className="venues-grid">
            {displayed.map((listing) => (
              <VenueCard key={listing.id} listing={listing} onOpen={onOpen} />
            ))}
          </div>
        )}
      </div>
      {currentPage?.error ? (
        <VenueFeedback error={venueError(currentPage.error, t, "readError")} />
      ) : null}
      {cursor ? (
        <button
          className="hooma-touch-action"
          type="button"
          onClick={() => void more()}
          disabled={currentPage?.pending}
        >
          {t(currentPage?.pending ? "loading" : "more")}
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
  const { kind, activities, group, activity, query } = resolveVenueDirectoryFilters(params);
  const [search, setSearch] = useState(query ?? "");
  useLayoutEffect(() => setSearch(query ?? ""), [query]);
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
    const normalized = search.trim();
    setSearch(normalized);
    changes({ q: normalized });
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
      <VenuesDirectory query={browse} onOpen={(id) => changes({ detail: id })} />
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
