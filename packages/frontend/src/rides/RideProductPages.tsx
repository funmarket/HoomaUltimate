import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { RideProductId } from "@hooma/contracts/ride-products";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideActivity, RideActivitySummary, rideActivityBrowseHref } from "./RideActivity";
import {
  activityOffer,
  activityRequest,
  type RideActivityItem,
  type RideActivitySide,
} from "./ride-activity-data";
import {
  resolveRideProductRoute,
  rideProductCopy,
  rideProductHref,
} from "./ride-product-presentation";
import { errorMessage } from "./ride-view-model";

const control = "hooma-outline-control hooma-action";

function RideBoundary({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="ride-page ride-hub">
      <div className="hooma-lane--content ride-hub__content">
        <Link className={control} to="/rides">
          Back to Ride
        </Link>
        <h1>{title}</h1>
        {children}
      </div>
    </section>
  );
}

export function RideProductPage({
  product,
  actor,
}: {
  product: string | undefined;
  actor: string | null;
}) {
  const route = resolveRideProductRoute(product, actor);
  if (route.kind === "unknown") {
    return (
      <RideBoundary title="Ride option unavailable">
        <p>This link does not identify a supported Ride product and action.</p>
      </RideBoundary>
    );
  }
  const { title, description } = rideProductCopy[route.product];
  if (route.kind === "reserved") {
    return (
      <RideBoundary title={title}>
        <p>{description}</p>
        <p>Not available yet.</p>
      </RideBoundary>
    );
  }
  return (
    <RideBoundary title={title}>
      <p>{description}</p>
      {route.kind === "chooser" ? (
        <div className="ride-hub__feed-controls">
          {route.actors.map((value) => (
            <Link className={control} key={value} to={rideProductHref(route.product, value)}>
              {value === "OFFER" ? "Offer seats" : "Request a lift"}
            </Link>
          ))}
        </div>
      ) : (
        <>
          <p>
            {route.actor === "OFFER" ? "Offer seats" : "Request a lift"} with {title}. The new
            posting form is not available yet.
          </p>
          <div className="ride-hub__feed-controls">
            <Link
              className={control}
              to={rideActivityBrowseHref(
                route.actor === "OFFER" ? "offers" : "requests",
                route.product,
              )}
            >
              Browse {route.actor === "OFFER" ? "offers" : "requests"} for {title}
            </Link>
          </div>
        </>
      )}
    </RideBoundary>
  );
}

export function RideProductBrowsePage({
  side,
  product,
}: {
  side: RideActivitySide;
  product: string | null;
}) {
  const route =
    product !== null
      ? resolveRideProductRoute(product, side === "offers" ? "OFFER" : "REQUEST")
      : null;
  if (route && route.kind !== "actor") {
    return (
      <RideBoundary title="Ride filter unavailable">
        <p>Choose a supported product and action from Ride.</p>
      </RideBoundary>
    );
  }
  const active: RideProductId | undefined = route?.product;
  return (
    <RideBoundary title={active ? rideProductCopy[active].title : "Ride activity"}>
      <RideActivity browse initialSide={side} {...(active ? { product: active } : {})} />
    </RideBoundary>
  );
}

export function RideProductDetailPage({ side, id }: { side: RideActivitySide; id: string }) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [retry, setRetry] = useState(0);
  const key = `${side}:${id}:${retry}`;
  const [result, setResult] = useState<{ key: string; item?: RideActivityItem; error?: string }>();
  useEffect(() => {
    let current = true;
    const request =
      side === "offers"
        ? api.products.getOffer(id).then((offer) => activityOffer(offer, api.offerPhotoUrl))
        : api.products.getRequest(id).then(activityRequest);
    void request
      .then((item) => {
        if (current) setResult({ key, item });
      })
      .catch((reason) => {
        if (current)
          setResult({ key, error: errorMessage(reason, "This ride could not be loaded.") });
      });
    return () => {
      current = false;
    };
  }, [api, id, key, side]);
  const accepted = result?.key === key ? result : undefined;
  return (
    <RideBoundary title={side === "offers" ? "Ride offer" : "Ride request"}>
      {!accepted ? <p role="status">Loading ride…</p> : null}
      {accepted?.error ? (
        <>
          <p role="alert">{accepted.error}</p>
          <button type="button" className={control} onClick={() => setRetry((value) => value + 1)}>
            Retry
          </button>
        </>
      ) : null}
      {accepted?.item ? (
        <article className="ride-hub__activity-row">
          <RideActivitySummary item={accepted.item} side={side} />
        </article>
      ) : null}
    </RideBoundary>
  );
}
