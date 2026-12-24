import { useHoomaTranslation } from "@hooma/ui";
import english from "@hooma/ui/watch-english";
import { useEffect, useMemo, useState } from "react";
import { PageBanner } from "../page-banner/PageBanner";
import type { WatchEventKind } from "@hooma/contracts";
import type { PublicEvent } from "../events/api";
import { useEventApi } from "../events/useEventApi";
import { CulturalEventCard } from "./CulturalEventCard";
import { WatchSectionNavigation } from "./WatchSectionNavigation";
import { WatchTicket } from "./WatchTicket";

function normalize(value: string | null | undefined): string {
  return value?.trim().toLocaleLowerCase() ?? "";
}

function watchKind(event: PublicEvent): WatchEventKind {
  return event.watchDetails?.kind === "CULTURAL" ? "CULTURAL" : "MATCH";
}

type TimeGroup = "today" | "tomorrow" | "thisWeek" | "later";

function groupForEvent(event: PublicEvent): TimeGroup {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const afterTomorrow = new Date(today);
  afterTomorrow.setDate(today.getDate() + 2);
  const nextWeek = new Date(today);
  nextWeek.setDate(today.getDate() + 7);
  const startsAt = new Date(event.startsAt);
  if (startsAt < tomorrow) return "today";
  if (startsAt < afterTomorrow) return "tomorrow";
  if (startsAt < nextWeek) return "thisWeek";
  return "later";
}

const timeGroupOrder: readonly TimeGroup[] = ["today", "tomorrow", "thisWeek", "later"];

export function WatchPage() {
  const eventApi = useEventApi();
  const { t: translate, language } = useHoomaTranslation("watch");
  // The route owns this synchronous English fallback. Catalog loading must never
  // unmount the banner, controls or event content, even when a request fails.
  const t = (key: keyof typeof english) => translate(key, { defaultValue: english[key] });
  const initialKind: WatchEventKind =
    new URLSearchParams(window.location.search).get("kind") === "CULTURAL" ? "CULTURAL" : "MATCH";
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<{
    message: string;
    fallback: "loadError" | "moreError";
  } | null>(null);
  const [kind, setKind] = useState<WatchEventKind>(initialKind);
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [houma, setHouma] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void eventApi
      .publicWatch()
      .then((page) => {
        if (!active) return;
        setEvents(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((reason) => {
        if (active)
          setError({
            message: reason instanceof Error ? reason.message : "",
            fallback: "loadError",
          });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [eventApi]);

  const visibleKindEvents = useMemo(
    () => events.filter((event) => watchKind(event) === kind),
    [events, kind],
  );

  const cities = useMemo(
    () =>
      [
        ...new Set(
          visibleKindEvents
            .map((event) => event.place?.city)
            .filter((value): value is string => Boolean(value)),
        ),
      ].sort(),
    [visibleKindEvents],
  );
  const houmas = useMemo(
    () =>
      [
        ...new Set(
          visibleKindEvents
            .map((event) => event.place?.houma)
            .filter((value): value is string => Boolean(value)),
        ),
      ].sort(),
    [visibleKindEvents],
  );

  const filteredEvents = useMemo(() => {
    const needle = normalize(query);
    return visibleKindEvents.filter((event) => {
      if (!event.place) return false;
      if (city && event.place.city !== city) return false;
      if (houma && event.place.houma !== houma) return false;
      if (!needle) return true;
      const culturalCategory =
        event.watchDetails?.kind === "CULTURAL" ? event.watchDetails.culturalCategory : null;
      return normalize(
        [
          event.title,
          event.description,
          culturalCategory,
          event.place.name,
          event.place.address,
          event.place.city,
          event.place.houma,
        ]
          .filter(Boolean)
          .join(" "),
      ).includes(needle);
    });
  }, [city, houma, query, visibleKindEvents]);

  const groups = useMemo(() => {
    const grouped = new Map<TimeGroup, PublicEvent[]>();
    for (const event of filteredEvents) {
      const label = groupForEvent(event);
      const group = grouped.get(label) ?? [];
      group.push(event);
      grouped.set(label, group);
    }
    return grouped;
  }, [filteredEvents]);

  function selectKind(nextKind: WatchEventKind) {
    setKind(nextKind);
    setCity("");
    setHouma("");
    const url = new URL(window.location.href);
    if (nextKind === "MATCH") url.searchParams.delete("kind");
    else url.searchParams.set("kind", nextKind);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await eventApi.publicWatch({ cursor: nextCursor });
      setEvents((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (reason) {
      setError({
        message: reason instanceof Error ? reason.message : "",
        fallback: "moreError",
      });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className="watch-page">
      <PageBanner placementId="WATCH_TOP" className="page-banner--watch" />

      <div className="hooma-lane--nav">
        <WatchSectionNavigation
          active="events"
          translateLabel={t}
          createEventHref={`/events/new?type=WATCH&kind=${kind}`}
        />
      </div>

      <div className="hooma-lane--nav">
        <div className="watch-kind-tabs" role="tablist" aria-label={t("categories")}>
          <button
            type="button"
            role="tab"
            aria-selected={kind === "MATCH"}
            className={kind === "MATCH" ? "watch-kind-tab is-active" : "watch-kind-tab"}
            onClick={() => selectKind("MATCH")}
          >
            {t("match")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={kind === "CULTURAL"}
            className={kind === "CULTURAL" ? "watch-kind-tab is-active" : "watch-kind-tab"}
            onClick={() => selectKind("CULTURAL")}
          >
            {t("cultural")}
          </button>
        </div>
      </div>

      <div className="hooma-lane--content">
        <div className="watch-discovery-controls">
          <label className="watch-search">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
              <path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <input
              aria-label={t("search")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={kind === "MATCH" ? t("searchMatches") : t("searchCultural")}
            />
          </label>
          <div className="watch-location-filters">
            <label>
              <span>{t("city")}</span>
              <select
                aria-label={t("city")}
                value={city}
                onChange={(event) => setCity(event.target.value)}
              >
                <option value="">{t("allCities")}</option>
                {cities.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("houma")}</span>
              <select
                aria-label={t("houma")}
                value={houma}
                onChange={(event) => setHouma(event.target.value)}
              >
                <option value="">{t("allHoumas")}</option>
                {houmas.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {error ? (
        <div className="hooma-lane--content">
          <p className="error">{error.message || t(error.fallback)}</p>
        </div>
      ) : null}
      {loading ? (
        <div className="hooma-lane--content">
          <p className="status">{t("loading")}</p>
        </div>
      ) : null}
      {!loading && filteredEvents.length
        ? timeGroupOrder.map((label) => {
            const items = groups.get(label);
            if (!items?.length) return null;
            return (
              <div className="hooma-lane--content" key={label}>
                <section className="watch-time-group" key={label}>
                  <h2 className="watch-time-group__heading">{t(label)}</h2>
                  <div className="watch-time-group__items">
                    {items.map((event) =>
                      kind === "MATCH" ? (
                        <WatchTicket key={event.id} event={event} />
                      ) : (
                        <CulturalEventCard
                          key={event.id}
                          event={event}
                          copy={{
                            category: t(
                              event.watchDetails?.kind === "CULTURAL"
                                ? event.watchDetails.culturalCategory
                                : "OTHER",
                            ),
                            going: t("going"),
                            locale: language,
                          }}
                        />
                      ),
                    )}
                  </div>
                </section>
              </div>
            );
          })
        : null}
      {!loading && nextCursor ? (
        <div className="hooma-lane--content">
          <button
            type="button"
            className="watch-load-more"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {t(loadingMore ? "loadingMore" : "loadMore")}
          </button>
        </div>
      ) : null}
      {!loading && !filteredEvents.length && !error ? (
        <div className="hooma-lane--content">
          <div className="watch-empty-state">
            <div className="watch-empty-state__icon" aria-hidden="true">
              ◫
            </div>
            <strong>{t(kind === "MATCH" ? "emptyMatch" : "emptyCultural")}</strong>
            <p>{t("emptyNote")}</p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
