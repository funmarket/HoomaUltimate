import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DiscoveryNowItem } from "@hooma/contracts/discovery";
import { HoomaNowFeed, useHoomaTranslation } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../context";
import { createDiscoveryApi } from "./api";
import { usePlayKickoffClock } from "../events/usePlayKickoffClock";

function messageFrom(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

export function HoomaNowSection() {
  const { api, transport } = useHoomaFrontend();
  const { t } = useHoomaTranslation("home");
  // Read through a ref: a language switch re-labels the error without restarting the live feed.
  const loadFailed = useRef(t("now.loadFailed"));
  loadFailed.current = t("now.loadFailed");
  const discoveryApi = useMemo(() => createDiscoveryApi(transport), [transport]);
  const [items, setItems] = useState<DiscoveryNowItem[]>([]);
  const playItems = useMemo(
    () => items.filter(({ activityType }) => activityType === "PLAY_EVENT"),
    [items],
  );
  const now = usePlayKickoffClock(playItems);
  const visibleItems = items.filter(
    (item) =>
      item.activityType !== "PLAY_EVENT" ||
      (item.startsAt !== null && Date.parse(item.startsAt) > now),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [focusCommunityId, setFocusCommunityId] = useState<string | undefined>();
  const [focusReady, setFocusReady] = useState(false);
  const refreshSeconds = useRef(30);

  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then((me) => {
        if (active) setFocusCommunityId(me?.communities[0]?.id);
      })
      .catch(() => {
        if (active) setFocusCommunityId(undefined);
      })
      .finally(() => {
        if (active) setFocusReady(true);
      });
    return () => {
      active = false;
    };
  }, [api]);

  const load = useCallback(
    async (showLoading = false) => {
      if (showLoading) setLoading(true);
      try {
        const response = await discoveryApi.now(30, focusCommunityId);
        setItems(response.items);
        refreshSeconds.current = response.refreshAfterSeconds;
        setError("");
      } catch (reason) {
        setError(messageFrom(reason, loadFailed.current));
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [discoveryApi, focusCommunityId],
  );

  useEffect(() => {
    if (!focusReady) return;
    let active = true;
    let timer = 0;

    const refresh = async (showLoading = false) => {
      if (!active) return;
      await load(showLoading);
      if (!active) return;
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") void refresh(false);
        else timer = window.setTimeout(() => void refresh(false), refreshSeconds.current * 1000);
      }, refreshSeconds.current * 1000);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") void load(false);
    };

    void refresh(true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [focusReady, load]);

  return (
    <section className="hooma-now" aria-labelledby="hooma-now-title">
      <header className="hooma-now__header">
        <div>
          <p className="hooma-now__eyebrow">{t("now.eyebrow")}</p>
          <h2 id="hooma-now-title" className="hooma-now__title">
            HOOMA NOW
          </h2>
          <p className="hooma-now__intro">
            {focusCommunityId ? t("now.introFocused") : t("now.intro")}
          </p>
        </div>
        <span className="hooma-now__live" aria-label={t("now.liveLabel")}>
          <span aria-hidden="true" /> {t("now.live")}
        </span>
      </header>

      {loading ? <p className="hooma-now__state">{t("now.loading")}</p> : null}
      {!loading && error && visibleItems.length === 0 ? (
        <div className="hooma-now__state hooma-now__state--error" role="status">
          <p>{error}</p>
          <button type="button" onClick={() => void load(true)}>
            {t("now.retry")}
          </button>
        </div>
      ) : null}
      {!loading && !error && visibleItems.length === 0 ? (
        <p className="hooma-now__state">{t("now.empty")}</p>
      ) : null}
      {visibleItems.length > 0 ? <HoomaNowFeed items={visibleItems} /> : null}
      {error && visibleItems.length > 0 ? (
        <p className="hooma-now__refresh-warning" role="status">
          {t("now.refreshPaused")}
        </p>
      ) : null}
    </section>
  );
}
