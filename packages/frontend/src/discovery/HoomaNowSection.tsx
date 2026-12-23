import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  homeNowRailFor,
  homeNowRailOrder,
  type HomeNowRail,
  type DiscoveryNowItem,
} from "@hooma/contracts/discovery";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createDiscoveryApi } from "./api";
import { displayHomeNow, homeNowCutoff } from "./home-now-view-model";
import { useNearbyDevicePosition } from "../maps/device/useNearbyDevicePosition";
import { HomeNowCard } from "./HomeNowCard";
import { NowRail } from "./NowRail";
import { usePlayKickoffClock } from "../events/usePlayKickoffClock";

export function HoomaNowSection() {
  const accountId = useIdentityScope();
  return <HomeNowContent key={accountId ?? "guest"} member={!!accountId} />;
}

function HomeNowContent({ member }: { readonly member: boolean }) {
  const { transport } = useHoomaFrontend();
  const { t: home } = useHoomaTranslation("home");
  const nearby = useNearbyDevicePosition("", { locateWhenGranted: true });
  const discoveryApi = useMemo(() => createDiscoveryApi(transport), [transport]);
  const [items, setItems] = useState<DiscoveryNowItem[]>([]);
  const cutoffs = useMemo(() => items.map((item) => ({ startsAt: homeNowCutoff(item) })), [items]);
  const now = usePlayKickoffClock(cutoffs);
  const visibleItems = useMemo(
    () => displayHomeNow(items, now, nearby.point),
    [items, now, nearby.point],
  );
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const refreshSeconds = useRef(30);
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(
    async (showLoading = false) => {
      if (pending.current) return;
      const controller = new AbortController();
      pending.current = controller;
      if (showLoading) setLoading(true);
      try {
        let response;
        try {
          response = await discoveryApi.now(30, controller.signal, member);
        } catch (error) {
          if (!member || controller.signal.aborted) throw error;
          // A failing protected read must not keep previously-authorized cards on screen.
          setItems([]);
          response = { ...(await discoveryApi.now(30, controller.signal)), partial: true };
        }
        if (controller.signal.aborted) return;
        setItems(response.items);
        refreshSeconds.current = response.refreshAfterSeconds;
        setFailed(response.partial === true);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (pending.current === controller) pending.current = null;
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [discoveryApi, member],
  );

  useEffect(() => {
    let active = true;
    let timer = 0;
    const refresh = async (first = false) => {
      if (first || document.visibilityState === "visible") await load(first);
      if (active) timer = window.setTimeout(() => void refresh(), refreshSeconds.current * 1000);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void load();
    };
    void refresh(true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      pending.current?.abort();
      pending.current = null;
    };
  }, [load]);

  const rails = homeNowRailOrder
    .map((title) => ({
      title,
      slides: visibleItems.filter((item) => homeNowRailFor(item.activityType) === title),
    }))
    .filter(({ slides }) => slides.length > 0);
  if (!rails.length) rails.push({ title: "HOOMA NOW", slides: [] });

  const controls = (
    <>
      {visibleItems.length > 1 ? (
        <div className="community-now__notice">
          <button
            className="hooma-touch-action community-now__secondary"
            type="button"
            disabled={nearby.pending}
            onClick={() => {
              if (nearby.point) nearby.clear();
              else void nearby.locate();
            }}
          >
            {nearby.pending
              ? home("now.findingLocation")
              : nearby.point
                ? home("now.clearLocation")
                : home("now.useLocation")}
          </button>
          {nearby.error ? <p role="status">{home("now.locationUnavailable")}</p> : null}
        </div>
      ) : null}
      {loading && !visibleItems.length ? <p role="status">{home("now.loading")}</p> : null}
      {!loading && failed ? (
        <div className="community-now__notice">
          <p role="status">{home(visibleItems.length ? "now.partial" : "now.loadFailed")}</p>
          <button className="hooma-touch-action" type="button" onClick={() => void load(true)}>
            {home("now.retry")}
          </button>
        </div>
      ) : null}
      {!loading && !failed && !visibleItems.length ? <p>{home("now.empty")}</p> : null}
    </>
  );

  return (
    <div className="home-now__sections">
      {rails.map(({ title, slides }, index) => (
        <HomeNowLane key={title} title={title} slides={slides}>
          {index === 0 ? controls : null}
        </HomeNowLane>
      ))}
    </div>
  );
}

function HomeNowLane({
  title,
  slides,
  children,
}: {
  readonly title: HomeNowRail;
  readonly slides: readonly DiscoveryNowItem[];
  readonly children: ReactNode;
}) {
  const { t, language } = useHoomaTranslation();
  const { t: home } = useHoomaTranslation("home");
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className="community-now" aria-labelledby={headingId}>
      <header className="home-now__heading">
        <h2 id={headingId} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        {title === "HOOMA NOW" ? (
          <span className="hooma-now__live" role="img" aria-label={home("now.liveLabel")}>
            <span aria-hidden="true" /> {home("now.live")}
          </span>
        ) : null}
      </header>
      {children}
      <NowRail
        slides={slides}
        language={language}
        fallbackFocus={heading}
        labels={{
          activities: t("nowBoard.boardActivities"),
          visible: t("nowBoard.boardVisible"),
          previous: t("nowBoard.boardPrevious"),
          next: t("nowBoard.boardNext"),
        }}
        renderSlide={(item, isActive) => <HomeNowCard item={item} isActive={isActive} />}
      />
    </section>
  );
}
