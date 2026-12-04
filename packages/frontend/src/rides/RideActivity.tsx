import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import type { RideProductId } from "@hooma/contracts/ride-products";
import { RideCompensationBadge } from "./RideCompensationBadge";
import type { RideActivityItem, RideActivitySide } from "./ride-activity-data";
import { rideProductCopy } from "./ride-product-presentation";
import { formatRideTime } from "./ride-view-model";
import { useRideActivity } from "./useRideActivity";

const sides = ["offers", "requests"] as const;
const sideLabel = { offers: "Offers", requests: "Requests" } as const;
const sourceLabel = { product: "Current rides", legacy: "Legacy rides" } as const;
const control = "hooma-outline-control";

export function rideActivityBrowseHref(side: RideActivitySide, product?: RideProductId) {
  const query = new URLSearchParams({ view: "activity", ...(product ? { product } : {}) });
  return `/rides/${side}?${query}`;
}

export function RideActivity({
  initialSide = "offers",
  onSideChange,
  browse = false,
  product,
}: {
  initialSide?: RideActivitySide;
  onSideChange?: (side: RideActivitySide) => void;
  browse?: boolean;
  product?: RideProductId;
}) {
  const [localSide, setLocalSide] = useState(initialSide);
  const side = onSideChange || browse ? initialSide : localSide;
  const instance = useId();
  const tabs = useRef<Partial<Record<RideActivitySide, HTMLButtonElement>>>({});
  const feed = useRideActivity({ side, limit: browse ? 20 : 3, ...(product ? { product } : {}) });
  function select(next: RideActivitySide) {
    if (onSideChange) onSideChange(next);
    else setLocalSide(next);
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? "offers"
        : event.key === "End"
          ? "requests"
          : side === "offers"
            ? "requests"
            : "offers";
    select(next);
    tabs.current[next]?.focus();
  }

  const { items } = feed;
  return (
    <section className="ride-hub__activity" aria-labelledby={`${instance}-title`}>
      <div className="ride-hub__heading">
        <h2 id={`${instance}-title`}>{browse ? sideLabel[side] : "Ride activity"}</h2>
        {!browse ? (
          <Link className={control} to={rideActivityBrowseHref(side, product)}>
            View all
          </Link>
        ) : null}
      </div>
      {!browse ? (
        <div className="ride-hub__tabs" role="tablist" aria-label="Ride activity type">
          {sides.map((value) => (
            <button
              key={value}
              type="button"
              className={control}
              role="tab"
              id={`${instance}-${value}`}
              aria-controls={`${instance}-feed`}
              aria-selected={side === value}
              tabIndex={side === value ? 0 : -1}
              onClick={() => select(value)}
              onKeyDown={onTabKey}
              ref={(element) => {
                if (element) tabs.current[value] = element;
              }}
            >
              {sideLabel[value]}
            </button>
          ))}
        </div>
      ) : null}
      <div
        id={`${instance}-feed`}
        role={browse ? undefined : "tabpanel"}
        aria-labelledby={browse ? undefined : `${instance}-${side}`}
        aria-busy={feed.initial}
        className="ride-hub__feed"
      >
        {feed.initial ? <p role="status">Loading Ride activity…</p> : null}
        {feed.sources.map(({ source, failure, operation }) =>
          failure ? (
            <div key={source} className="ride-hub__feedback">
              <p role={operation ? "status" : "alert"} id={`${instance}-${source}-error`}>
                {operation
                  ? `Retrying ${sourceLabel[source].toLowerCase()}…`
                  : `${sourceLabel[source]} are unavailable. ${failure.message}`}
              </p>
              <button
                className={control}
                type="button"
                aria-describedby={`${instance}-${source}-error`}
                onClick={() => feed.retry(source)}
                disabled={Boolean(operation)}
              >
                Retry
              </button>
            </div>
          ) : null,
        )}
        {!items.length && feed.settled && feed.sources.every(({ failure }) => !failure) ? (
          <p role="status">No active {side} yet.</p>
        ) : null}
        {items.length > 0 ? (
          <ul className="ride-hub__activity-list">
            {(browse ? items : items.slice(0, 3)).map((item) => (
              <li key={item.href}>
                <Link className="ride-hub__activity-row" to={item.href}>
                  <RideActivitySummary item={item} side={side} />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {feed.available ? (
          <div className="ride-hub__feed-controls">
            <button
              className={control}
              type="button"
              onClick={feed.refresh}
              disabled={feed.refreshing}
            >
              {feed.refreshing ? "Refreshing…" : "Refresh"}
            </button>
            {browse && feed.hasMore ? (
              <button
                className={control}
                type="button"
                onClick={feed.more}
                disabled={!feed.canLoadMore}
              >
                {feed.loadingMore && !feed.canLoadMore ? "Loading…" : "Load more"}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function RideActivitySummary({
  item,
  side,
}: {
  item: RideActivityItem;
  side: RideActivitySide;
}) {
  return (
    <>
      {item.photoUrl ? (
        <img className="ride-hub__vehicle" src={item.photoUrl} alt="" loading="lazy" />
      ) : null}
      <span className="ride-hub__activity-copy">
        <small>{item.product ? rideProductCopy[item.product].title : "Legacy ride"}</small>
        <strong>
          {item.area} → {item.destination}
        </strong>
        <small>
          <time dateTime={item.time}>{formatRideTime(item.time)}</time> · {item.seats}{" "}
          {side === "offers" ? "seats open" : "riders"}
        </small>
        <RideCompensationBadge
          terms={item.terms}
          mode={side === "requests" ? "request" : "offer"}
        />
      </span>
    </>
  );
}
