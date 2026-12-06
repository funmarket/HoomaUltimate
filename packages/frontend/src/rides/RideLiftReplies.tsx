import { useEffect, useMemo, useState } from "react";
import type { RideLiftResponseReceipt } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { LIFT_STATUS_COPY, liftReceiptHref } from "./ride-lift-view-model";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";

/** My Rides section: the lift replies this account sent, each linking to its private receipt. */
export function RideLiftReplies() {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [items, setItems] = useState<RideLiftResponseReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setItems([]);
    setError("");
    setLoading(true);
    api
      .listLiftReceipts()
      .then((value) => {
        if (active) setItems(Array.isArray(value) ? value : []);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            protectedError(reason, errorMessage(reason, "Lift replies could not be loaded")),
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, protectedError]);

  if (loading) return null;
  if (!items.length && !error) return null;
  return (
    <section className="ride-home-panel panel" aria-label="My Lift Replies">
      <h2>My Lift Replies</h2>
      {error ? <p className="ride-state panel error">{error}</p> : null}
      <div className="ride-recent-list">
        {items.map((item) => (
          <article className="ride-recent-card" key={item.id}>
            <span className="ride-recent-card__body">
              <strong dir="auto">{destinationLabel(item.request.destination)}</strong>
              <span>
                {item.status} · {formatRideTime(item.request.desiredDepartureAt)}
              </span>
              <span>{LIFT_STATUS_COPY[item.status]}</span>
              <span className="ride-recent-card__actions">
                <a className="ride-link" href={liftReceiptHref(item.rideRequestId)}>
                  View reply
                </a>
              </span>
            </span>
          </article>
        ))}
      </div>
    </section>
  );
}
