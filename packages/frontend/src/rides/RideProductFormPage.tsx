import type {
  OwnerRideV2Offer,
  OwnerRideV2Request,
  RideProductId,
  RideV2Actor,
} from "@hooma/contracts/ride-products";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { newRideProductDraft, rideProductDraftFromOwner } from "./ride-product-draft";
import { RideProductWriter } from "./RideProductWriter";
import { resolveRideProductRoute } from "./ride-product-presentation";
import { rideProductDetailHref } from "./ride-product-form-navigation";
import { errorMessage } from "./ride-view-model";

export function RideProductCreatePage({
  product,
  actor,
}: {
  product: RideProductId;
  actor: RideV2Actor;
}) {
  return (
    <RideProductWriter
      key={`${product}:${actor}`}
      initial={newRideProductDraft(product, actor)}
      cancelHref={`/rides/product/${product}`}
    />
  );
}

type OwnerReadback = OwnerRideV2Offer | OwnerRideV2Request;
type EditState = { kind: "ready"; item: OwnerReadback } | { kind: "error"; message: string };

export function RideProductEditPage({ actor, id }: { actor: RideV2Actor; id: string }) {
  const { transport, authenticationHref } = useHoomaFrontend();
  const location = useLocation();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [state, setState] = useState<EditState>();
  const [attempt, setAttempt] = useState(0);
  const back = rideProductDetailHref(actor, id);
  useEffect(() => {
    let active = true;
    const read = actor === "OFFER" ? api.products.manageOffer(id) : api.products.manageRequest(id);
    void read.then(
      (item) => {
        if (active) setState({ kind: "ready", item });
      },
      (reason: unknown) => {
        if (active)
          setState({ kind: "error", message: errorMessage(reason, "Unable to load this Ride.") });
      },
    );
    return () => {
      active = false;
    };
  }, [actor, api, attempt, id]);
  if (!state)
    return (
      <div className="hooma-lane--content">
        <p className="status" role="status">
          Loading Ride details…
        </p>
      </div>
    );
  if (state.kind === "error") {
    const signIn = authenticationHref(location.pathname + location.search);
    return (
      <div className="hooma-lane--content">
        <section className="ride-page ride-hub">
          <h1>Ride editing unavailable</h1>
          <p role="alert">{state.message}</p>
          <div className="ride-hub__feed-controls">
            <button
              type="button"
              className="hooma-outline-control"
              onClick={() => {
                setState(undefined);
                setAttempt((value) => value + 1);
              }}
            >
              Retry
            </button>
            {signIn ? (
              <Link className="hooma-outline-control" to={signIn}>
                Sign in
              </Link>
            ) : null}
            <Link className="hooma-outline-control" to={back}>
              Back to Ride
            </Link>
          </div>
        </section>
      </div>
    );
  }
  const { item } = state;
  const route = resolveRideProductRoute(item.productId, actor);
  const mutable =
    "totalSeats" in item
      ? ["OPEN", "FULL"].includes(item.status) && Date.parse(item.departureAt) > Date.now()
      : item.status === "OPEN" && Date.parse(item.expiresAt) > Date.now();
  if (route.kind !== "actor" || !mutable) {
    return (
      <div className="hooma-lane--content">
        <section className="ride-page ride-hub">
          <h1>Ride details are read-only</h1>
          <p>This Ride can no longer be edited.</p>
          <Link className="hooma-outline-control" to={back}>
            Back to Ride
          </Link>
        </section>
      </div>
    );
  }
  return (
    <RideProductWriter
      initial={rideProductDraftFromOwner(actor, item)}
      recordId={id}
      cancelHref={back}
    />
  );
}
