import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RideV2ListQuery, RideV2Page } from "@hooma/contracts/ride-products";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { activityOffer, activityRequest, type RideActivityItem } from "./ride-activity-data";
import { rideProductCopy } from "./ride-product-presentation";
import { errorMessage, formatRideTime } from "./ride-view-model";

const pageSize = 20;
type PageReader<T> = (query: RideV2ListQuery) => Promise<RideV2Page<T>>;
type ListState<T> = {
  reader: PageReader<T>;
  items: T[];
  nextCursor: string | null;
  loading: boolean;
  error?: string;
};

function empty<T>(reader: PageReader<T>): ListState<T> {
  return { reader, items: [], nextCursor: null, loading: true };
}

function RideProductMineList<T extends { id: string }>({
  title,
  read,
  renderItem,
}: {
  title: string;
  read: PageReader<T>;
  renderItem: (record: T) => ReactNode;
}) {
  const { protectedError } = useHoomaFrontend();
  const [state, setState] = useState<ListState<T>>(() => empty(read));
  const accepted = state.reader === read ? state : empty(read);
  const loadGeneration = useRef(0);
  const busy = useRef(false);
  const readCurrent = useRef(read);
  readCurrent.current = read;
  const load = useMemo(
    () => async (cursor?: string) => {
      if (busy.current) return;
      busy.current = true;
      const generation = ++loadGeneration.current;
      const isCurrent = () => loadGeneration.current === generation && readCurrent.current === read;
      setState((previous) => ({
        reader: read,
        items: cursor && previous.reader === read ? previous.items : [],
        nextCursor: cursor ?? null,
        loading: true,
      }));
      try {
        const page = await read({ limit: pageSize, ...(cursor ? { cursor } : {}) });
        if (isCurrent()) {
          setState((previous) => {
            const items = new Map((cursor ? previous.items : []).map((item) => [item.id, item]));
            for (const item of page.items) items.set(item.id, item);
            return {
              reader: read,
              items: [...items.values()],
              nextCursor: page.nextCursor,
              loading: false,
            };
          });
        }
      } catch (reason) {
        if (isCurrent()) {
          const error = protectedError(
            reason,
            errorMessage(reason, "This list could not be loaded."),
          );
          setState((previous) => ({ ...previous, error, loading: false }));
        }
      } finally {
        if (isCurrent()) busy.current = false;
      }
    },
    [protectedError, read],
  );

  useEffect(() => {
    void load();
    return () => {
      loadGeneration.current++;
      busy.current = false;
    };
  }, [load]);

  return (
    <section className="ride-home-panel panel">
      <h3>{title}</h3>
      <div className="ride-recent-list">
        {accepted.items.map((record) => (
          <div key={record.id}>{renderItem(record)}</div>
        ))}
      </div>
      {accepted.loading ? <p role="status">Loading {title.toLowerCase()}…</p> : null}
      {!accepted.loading && !accepted.error && !accepted.items.length ? (
        <p className="muted">No {title.toLowerCase()} yet.</p>
      ) : null}
      {accepted.error ? <p role="alert">{accepted.error}</p> : null}
      {accepted.error || accepted.nextCursor ? (
        <button
          type="button"
          className="ride-button"
          disabled={accepted.loading}
          onClick={() => void load(accepted.nextCursor ?? undefined)}
        >
          {accepted.error ? `Retry ${title.toLowerCase()}` : `Load more ${title.toLowerCase()}`}
        </button>
      ) : null}
    </section>
  );
}

function RideProductMineCard({
  item,
  status,
  action,
  mode,
}: {
  item: RideActivityItem;
  status: string;
  action: string;
  mode: "offer" | "request";
}) {
  return (
    <article className="ride-recent-card ride-recent-card--owned">
      <div className="ride-recent-card__body">
        <strong>{item.destination}</strong>
        <span>
          {item.product ? `${rideProductCopy[item.product].title} · ` : null}
          {status} · {formatRideTime(item.time)}
        </span>
        <RideCompensationBadge terms={item.terms} mode={mode} />
        <a className="ride-link" href={item.href}>
          {action}
        </a>
      </div>
    </article>
  );
}

export function RideProductMine() {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);

  return (
    <>
      <RideProductMineList
        title="Ride product offers"
        read={api.products.myOffers}
        renderItem={(offer) => (
          <RideProductMineCard
            item={activityOffer(offer, api.offerPhotoUrl)}
            status={offer.status}
            action="Manage offer"
            mode="offer"
          />
        )}
      />
      <RideProductMineList
        title="Ride product requests"
        read={api.products.myRequests}
        renderItem={(request) => (
          <RideProductMineCard
            item={activityRequest(request)}
            status={request.status}
            action="Manage request"
            mode="request"
          />
        )}
      />
      <RideProductMineList
        title="Ride product participations"
        read={api.products.participating}
        renderItem={(participation) => (
          <RideProductMineCard
            item={activityOffer(participation.offer, api.offerPhotoUrl)}
            status={participation.status}
            action="View Ride participation"
            mode="offer"
          />
        )}
      />
    </>
  );
}
