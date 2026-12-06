import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRideRequest } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import {
  createRideApi,
  type RideMineResponse,
  type RideRequestResponseForOwner,
  type RideRequestResponseState,
} from "./api";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";
import { RideHistoryIcon } from "./RideIcons";

type ResponseStatus = RideRequestResponseForOwner["status"];

/** What the responding driver sees for their own saved response. */
const DRIVER_OUTCOME: Record<ResponseStatus, { label: string; detail: string }> = {
  OFFERED: { label: "Pending", detail: "Waiting for the passenger's decision" },
  ACCEPTED: { label: "Accepted", detail: "You are the selected driver" },
  REJECTED: { label: "Declined", detail: "Your response was declined" },
};

const OWNER_OUTCOME: Record<ResponseStatus, string> = {
  OFFERED: "Pending",
  ACCEPTED: "Selected driver",
  REJECTED: "Declined",
};

function driverLabel(response: RideRequestResponseForOwner): string {
  return response.driver
    ? `${response.driver.displayName} (@${response.driver.username})`
    : "HOOMA driver";
}

/**
 * Driver responses on a Request detail. A driver sees their own response and, while the server allows
 * it, Offer a lift. The Request owner sees every response and decides. Exact pickup is never shown.
 */
export function RideRequestResponsePanel({
  requestId,
  owner,
  canDecide,
  refreshToken,
  onChanged,
}: {
  readonly requestId: string;
  readonly owner: boolean;
  readonly canDecide: boolean;
  readonly refreshToken: number;
  readonly onChanged: () => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [driverState, setDriverState] = useState<RideRequestResponseState | null>(null);
  const [responses, setResponses] = useState<readonly RideRequestResponseForOwner[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const mutationGeneration = useRef(0);

  useEffect(() => {
    return () => {
      mutationGeneration.current++;
    };
  }, [api, owner, requestId]);

  useEffect(() => {
    let active = true;
    setLoaded(false);
    setLoadError("");
    const read = owner
      ? api.listRequestResponses(requestId).then((list) => {
          if (active) setResponses(list.items);
        })
      : api.getMyRequestResponse(requestId).then((state) => {
          if (active) setDriverState(state);
        });
    void read
      .catch((reason) => {
        if (!active) return;
        // A failed read must not leave authorization-dependent actions available.
        setResponses([]);
        setDriverState(null);
        const signedOut = reason instanceof HoomaApiError && reason.status === 401;
        setLoadError(signedOut ? "" : errorMessage(reason, "Driver responses could not be loaded"));
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [api, owner, refreshToken, requestId]);

  async function run(action: () => Promise<unknown>, failure: string) {
    const generation = ++mutationGeneration.current;
    setBusy(true);
    setActionError("");
    try {
      await action();
      if (generation !== mutationGeneration.current) return;
      setLoaded(false);
      onChanged();
    } catch (reason) {
      if (generation === mutationGeneration.current)
        setActionError(protectedError(reason, failure));
    } finally {
      if (generation === mutationGeneration.current) setBusy(false);
    }
  }

  const errors = (
    <>
      {loadError ? (
        <div className="ride-state panel error" role="alert">
          <p>{loadError}</p>
          <button className="ride-button" type="button" onClick={onChanged}>
            Retry
          </button>
        </div>
      ) : null}
      {actionError ? <p className="ride-state panel error">{actionError}</p> : null}
    </>
  );

  if (owner) {
    return (
      <section className="ride-form panel">
        <p className="eyebrow">DRIVER RESPONSES</p>
        {errors}
        {responses.map((response) => (
          <article className="ride-participation" key={response.id}>
            <div>
              <strong>{OWNER_OUTCOME[response.status]}</strong>
              <span>{driverLabel(response)}</span>
            </div>
            {response.status === "OFFERED" && canDecide && loaded && !loadError ? (
              <div className="ride-actions">
                <button
                  className="ride-button ride-button--primary"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => api.acceptRequestResponse(requestId, response.id),
                      "Unable to accept this driver",
                    )
                  }
                >
                  Accept
                </button>
                <button
                  className="ride-button"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => api.rejectRequestResponse(requestId, response.id),
                      "Unable to decline this driver",
                    )
                  }
                >
                  Decline
                </button>
              </div>
            ) : null}
          </article>
        ))}
        {loaded && !responses.length && !loadError ? (
          <p className="muted">No drivers have responded yet.</p>
        ) : null}
      </section>
    );
  }

  if (!driverState) return loadError ? errors : null;
  if (driverState.response) {
    const outcome = DRIVER_OUTCOME[driverState.response.status];
    return (
      <section className="ride-form panel">
        <p className="eyebrow">YOUR RESPONSE</p>
        <h2>{outcome.label}</h2>
        <p>{outcome.detail}</p>
        <p className="muted">Exact pickup details stay private.</p>
        {errors}
      </section>
    );
  }
  if (!driverState.canRespond || !loaded || loadError) return loadError ? errors : null;
  return (
    <section className="ride-form panel">
      <p className="eyebrow">GIVE A LIFT</p>
      <p className="muted">The passenger chooses one driver. Exact pickup details stay private.</p>
      {errors}
      <button
        className="ride-button ride-button--primary"
        type="button"
        disabled={busy}
        onClick={() => void run(() => api.respondToRequest(requestId), "Unable to offer a lift")}
      >
        Offer a lift
      </button>
    </section>
  );
}

/** Whether the Request is still open for matching, using the stored expiry rather than worker timing. */
function requestStateLabel(request: PublicRideRequest, now: number): string {
  if (
    (request.status === "OPEN" || request.status === "MATCHED") &&
    Date.parse(request.expiresAt) <= now
  )
    return "Request expired";
  return `Request ${request.status.toLowerCase()}`;
}

/**
 * A driver's saved response in My Rides. The response outcome and the Request's current state are
 * separate facts: "Accepted · Request expired" is not an active ride.
 */
export function RideMineResponseCard({
  response,
  now,
}: {
  readonly response: RideMineResponse;
  readonly now: number;
}) {
  const request = response.request;
  const open = request.status === "OPEN" && Date.parse(request.expiresAt) > now;
  const body = (
    <>
      <span className="ride-recent-card__avatar" aria-hidden="true">
        <RideHistoryIcon />
      </span>
      <span className="ride-recent-card__body">
        <strong>{destinationLabel(request.destination)}</strong>
        <span>
          {DRIVER_OUTCOME[response.status].label} · {requestStateLabel(request, now)}
        </span>
        <span>
          {formatRideTime(request.desiredDepartureAt)} · {request.passengerCount} passenger
          {request.passengerCount === 1 ? "" : "s"} from {request.pickupAreaLabel}
        </span>
      </span>
    </>
  );
  // A closed Request has left the public detail route, so only an open one links back to it.
  return open ? (
    <a className="ride-recent-card" href={`/rides/requests/${encodeURIComponent(request.id)}`}>
      {body}
    </a>
  ) : (
    <article className="ride-recent-card">{body}</article>
  );
}
