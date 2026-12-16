import { useCommunityText } from "../communities/use-community-text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HelpTaxonomyResponse } from "@hooma/contracts/help-taxonomy";
import type { HelpRequest } from "@hooma/contracts/requests";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { PageBanner } from "../page-banner/PageBanner";
import { DonationIcon, PlusIcon } from "../help/HelpIcons";
import { createRequestsApi, type RequestsListQuery } from "./api";
import { HelpTabs } from "./HelpTabs";
import { RequestFeed } from "./RequestFeed";
import { RequestTaxonomyFilters } from "./RequestTaxonomyFilters";

export type RequestsPageTab = "requests" | "donations";

/**
 * Orchestrates the Help Requests surface: identity, list loading, filters and
 * loading/error/empty/list states. Card, filter and tab rendering belongs to
 * their own focused units; the backend stays authoritative for visibility.
 */
export function RequestsPage({ tab = "requests" }: { readonly tab?: RequestsPageTab }) {
  const identity = useIdentityScope();
  return (
    <RequestsPageContent
      key={identity === undefined ? "unscoped" : identity === null ? "guest" : `user:${identity}`}
      tab={tab}
    />
  );
}

function RequestsPageContent({ tab = "requests" }: { readonly tab?: RequestsPageTab }) {
  const { t, language } = useCommunityText();
  const { api, transport, protectedError } = useHoomaFrontend();
  const requestsApi = useMemo(() => createRequestsApi(transport), [transport]);
  const [items, setItems] = useState<HelpRequest[]>([]);
  const [taxonomy, setTaxonomy] = useState<HelpTaxonomyResponse | null>(null);
  const [filters, setFilters] = useState<RequestsListQuery>({ surface: "REQUESTS" });
  const [debouncedCity, setDebouncedCity] = useState<string | undefined>();
  const [debouncedHouma, setDebouncedHouma] = useState<string | undefined>();
  const [debouncedQuery, setDebouncedQuery] = useState<string | undefined>();
  const [memberViewer, setMemberViewer] = useState<boolean | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(tab === "requests");
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<{
    message: string;
    key: "loadRequestsError" | "loadRequestCategoriesError" | "loadMoreRequestsError";
  } | null>(null);
  const listGeneration = useRef(0);

  const effectiveFilters = useMemo<RequestsListQuery>(
    () => ({
      surface: "REQUESTS",
      ...(filters.requestType ? { requestType: filters.requestType } : {}),
      ...(filters.sport ? { sport: filters.sport } : {}),
      ...(filters.subcategoryId ? { subcategoryId: filters.subcategoryId } : {}),
      ...(filters.needId ? { needId: filters.needId } : {}),
      ...(debouncedCity ? { city: debouncedCity } : {}),
      ...(debouncedHouma ? { houma: debouncedHouma } : {}),
      ...(debouncedQuery ? { q: debouncedQuery } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.limit ? { limit: filters.limit } : {}),
    }),
    [
      debouncedCity,
      debouncedHouma,
      debouncedQuery,
      filters.limit,
      filters.needId,
      filters.requestType,
      filters.sport,
      filters.status,
      filters.subcategoryId,
    ],
  );

  useEffect(() => {
    const handle = setTimeout(() => {
      setDebouncedCity(filters.city);
      setDebouncedHouma(filters.houma);
      setDebouncedQuery(filters.q?.trim() || undefined);
    }, 300);
    return () => clearTimeout(handle);
  }, [filters.city, filters.houma, filters.q]);

  useEffect(() => {
    if (tab !== "requests") return;
    let active = true;
    void requestsApi
      .taxonomy("REQUESTS")
      .then((result) => {
        if (active) setTaxonomy(result);
      })
      .catch((reason) => {
        if (active)
          setError({
            message: protectedError(reason, "Unable to load Request categories"),
            key: "loadRequestCategoriesError",
          });
      });
    return () => {
      active = false;
    };
  }, [protectedError, requestsApi, tab]);

  useEffect(() => {
    if (tab !== "requests") return;
    let active = true;
    setError(null);
    void api.identity
      .meOptional()
      .then((me) => {
        if (active) setMemberViewer(Boolean(me));
      })
      .catch((reason) => {
        if (active) {
          setError({
            message: protectedError(reason, "Unable to load Requests"),
            key: "loadRequestsError",
          });
          setMemberViewer(null);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [api, protectedError, tab]);

  useEffect(() => {
    if (tab !== "requests" || memberViewer === null) return;
    let active = true;
    listGeneration.current += 1;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setNextCursor(null);
    void (async () => {
      try {
        const result = memberViewer
          ? await requestsApi.memberList(effectiveFilters)
          : await requestsApi.publicList(effectiveFilters);
        if (active) {
          setItems(result.items);
          setNextCursor(result.nextCursor);
        }
      } catch (reason) {
        if (active)
          setError({
            message: protectedError(reason, "Unable to load Requests"),
            key: "loadRequestsError",
          });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      listGeneration.current += 1;
    };
  }, [effectiveFilters, memberViewer, protectedError, requestsApi, tab]);

  async function loadMore() {
    if (!nextCursor || memberViewer === null || loadingMore) return;
    const generation = listGeneration.current;
    setLoadingMore(true);
    setError(null);
    try {
      const input = { ...effectiveFilters, cursor: nextCursor };
      const result = memberViewer
        ? await requestsApi.memberList(input)
        : await requestsApi.publicList(input);
      if (generation !== listGeneration.current) return;
      setItems((current) => [
        ...current,
        ...result.items.filter((item) => !current.some((existing) => existing.id === item.id)),
      ]);
      setNextCursor(result.nextCursor);
    } catch (reason) {
      if (generation === listGeneration.current)
        setError({
          message: protectedError(reason, "Unable to load more Requests"),
          key: "loadMoreRequestsError",
        });
    } finally {
      if (generation === listGeneration.current) setLoadingMore(false);
    }
  }

  const loadCardImage = useCallback(
    async (requestId: string) => {
      const delivery = memberViewer
        ? await requestsApi.memberImageDelivery(requestId)
        : await requestsApi.publicImageDelivery(requestId);
      return delivery.contentUrl;
    },
    [memberViewer, requestsApi],
  );

  const donationsActive = tab === "donations";
  const hasActiveDiscoveryFilters = Boolean(
    filters.q ||
    filters.sport ||
    filters.subcategoryId ||
    filters.needId ||
    filters.city ||
    filters.houma ||
    filters.status,
  );

  return (
    <section className="page requests-page">
      <PageBanner placementId="REQUESTS_TOP" className="page-banner--requests" />
      {tab === "requests" ? (
        <div className="hooma-lane--content">
          <a
            className="help-action hooma-outline-control hooma-action hooma-outline-control--primary requests-page__create-action"
            href="/requests/new"
          >
            <PlusIcon />
            <span>{t("newRequest")}</span>
          </a>
        </div>
      ) : null}

      <div className="hooma-lane--nav">
        <HelpTabs tab={tab} />
      </div>

      {donationsActive ? (
        <div className="hooma-lane--content">
          <section className="requests-empty panel">
            <DonationIcon className="requests-empty__icon" />
            <span className="eyebrow">DONATIONS</span>
            <h2>Donations are not live yet.</h2>
            <p className="muted">
              The Donations area is now part of HOOMA Help navigation. Giving and claiming items
              will stay disabled until the Donations domain, permissions, and lifecycle are
              implemented.
            </p>
          </section>
        </div>
      ) : (
        <>
          {taxonomy ? (
            <div className="hooma-lane--content">
              <RequestTaxonomyFilters
                translate={t}
                taxonomy={taxonomy}
                value={filters}
                onChange={setFilters}
                collapsible
              />
            </div>
          ) : null}
          <div className="hooma-lane--content">
            <RequestFeed
              translate={t}
              dateLocale={language === "en" ? undefined : language}
              items={items}
              loading={loading || !taxonomy}
              error={error ? (language === "en" ? error.message : t(error.key)) : ""}
              nextCursor={nextCursor}
              loadingMore={loadingMore}
              filtered={hasActiveDiscoveryFilters}
              loadImage={loadCardImage}
              onLoadMore={() => void loadMore()}
            />
          </div>
        </>
      )}
    </section>
  );
}
