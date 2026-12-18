import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PublicRideRequest } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import {
  createRideApi,
  type RideMineResponse,
  type RideRequestResponseForOwner,
  type RideRequestResponseState,
} from "./api";
import {
  destinationLabel,
  errorMessage,
  formatRideTime,
  rideDirectionLabel,
} from "./ride-view-model";
import { loadRideDiscoveryPages } from "./ride-discovery-refresh";
import { RideHistoryIcon } from "./RideIcons";
import { RideCoordinationCard, RideCoordinationMeetingPoint } from "./RideCoordinationCard";
import { RideSharedPickupDirections } from "./RideSharedPickupDirections";
import { RideRequestResponseWhistleBoard } from "../whistle/HoomaWhistleBoard";
import { RideDriverCardButton } from "./RideDriverCardButton";

type ResponseStatus = RideRequestResponseForOwner["status"];

/** What the responding driver sees for their own saved response. */
const DRIVER_OUTCOME: Record<ResponseStatus, { label: string; detail: string }> = {
  OFFERED: { label: "Pending", detail: "Waiting for the passenger's decision" },
  ACCEPTED: { label: "Accepted", detail: "You are the selected driver" },
  REJECTED: { label: "Declined", detail: "Your response was declined" },
};

/** A reply still pending on a Request that can no longer be decided needs nothing from the driver. */
const CLOSED_PENDING_DETAIL = "No decision is pending from you now";
/** Headline when the Request's closed state is known (My Rides); the state suffix names how it closed. */
const CLOSED_PENDING_LABEL = "No decision";
/** Headline when the page only knows the Request could not be loaded, not why. */
const SAVED_RESPONSE_LABEL = "Response saved";

/** Where the Request's journey label is unavailable (for example the closed view), never a guessed one. */
const RIDE_REQUEST_LABEL = "Ride request";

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
  closed = false,
  closedNotice = null,
  canDecide,
  selectionLive = false,
  departureAt = null,
  rideLabel = null,
  openRideHref,
  refreshToken,
  onChanged,
  onAccepted,
}: {
  readonly requestId: string;
  readonly owner: boolean;
  /** The Request itself can no longer be viewed: show only the driver's saved outcome, never an offer. */
  readonly closed?: boolean;
  /**
   * Closed view only: shown once the driver's read has finished and no live selection exists. A live
   * selection keeps its private card instead, so a closed notice never contradicts it.
   */
  readonly closedNotice?: ReactNode;
  readonly canDecide: boolean;
  /** Owner view: the Request is MATCHED with its selected driver, so the private card is open. */
  readonly selectionLive?: boolean;
  /** The Request's desired departure when the page can show it. */
  readonly departureAt?: string | null;
  /** The Request's own journey label (`rideDirectionLabel`), or null where the Request is unavailable. */
  readonly rideLabel?: string | null;
  /** Where the accepted Ride opens, for a surface that does not render the private card itself. */
  readonly openRideHref?: string;
  readonly refreshToken: number;
  readonly onChanged: () => void;
  /** The owner accepted a driver (not a decline): lets a surface keep its own Ride entry continuous. */
  readonly onAccepted?: () => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [driverState, setDriverState] = useState<RideRequestResponseState | null>(null);
  const [responses, setResponses] = useState<readonly RideRequestResponseForOwner[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const mutationGeneration = useRef(0);
  // Owner pages already loaded, kept across refreshes, and the newest read: a result from an older
  // refresh or another Request must never replace or extend what the owner is looking at.
  const pageDepth = useRef(1);
  const readGeneration = useRef(0);

  useEffect(() => {
    pageDepth.current = 1;
    setDriverState(null);
    return () => {
      mutationGeneration.current++;
    };
  }, [api, owner, requestId]);

  useEffect(() => {
    let active = true;
    const generation = ++readGeneration.current;
    setLoadingMore(false);
    setLoaded(false);
    setLoadError("");
    // Never keep a previously shared pickup on screen while its authorization is being re-read.
    setDriverState((state) => (state?.sharedPickup ? { ...state, sharedPickup: null } : state));
    const read = owner
      ? loadRideDiscoveryPages(
          (cursor) => api.listRequestResponses(requestId, cursor),
          pageDepth.current,
        ).then((list) => {
          if (!active || generation !== readGeneration.current) return;
          setResponses(list.items);
          setNextCursor(list.nextCursor);
        })
      : api.getMyRequestResponse(requestId).then((state) => {
          if (active) setDriverState(state);
        });
    void read
      .catch((reason) => {
        if (!active) return;
        // A failed read must not leave authorization-dependent actions available.
        pageDepth.current = 1;
        setResponses([]);
        setNextCursor(null);
        setDriverState(null);
        const signedOut = reason instanceof HoomaApiError && reason.status === 401;
        setLoadError(signedOut ? "" : errorMessage(reason, "Driver responses could not be loaded"));
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
      readGeneration.current++;
    };
  }, [api, owner, refreshToken, requestId]);

  async function loadMore() {
    // While a refresh is reading, the previous cursor is not current.
    if (!nextCursor || loadingMore || !loaded) return;
    const generation = mutationGeneration.current;
    const read = readGeneration.current;
    setLoadingMore(true);
    setActionError("");
    try {
      const list = await api.listRequestResponses(requestId, nextCursor);
      if (generation !== mutationGeneration.current || read !== readGeneration.current) return;
      pageDepth.current += 1;
      // A response decided meanwhile keeps its newest saved state; pages never duplicate a row.
      setResponses((current) => {
        const seen = new Set(current.map((response) => response.id));
        return [...current, ...list.items.filter((response) => !seen.has(response.id))];
      });
      setNextCursor(list.nextCursor);
    } catch (reason) {
      if (generation === mutationGeneration.current && read === readGeneration.current)
        setActionError(protectedError(reason, "More driver responses could not be loaded"));
    } finally {
      if (read === readGeneration.current) setLoadingMore(false);
    }
  }

  async function run(
    action: () => Promise<unknown>,
    failure: string,
    recovery?: { readonly acceptedResponseId: string } | { readonly reconcileDriverResponse: true },
  ) {
    const generation = ++mutationGeneration.current;
    setBusy(true);
    setActionError("");
    try {
      await action();
      if (generation !== mutationGeneration.current) return;
      setLoaded(false);
      if (recovery && "acceptedResponseId" in recovery) onAccepted?.();
      onChanged();
    } catch (reason) {
      if (
        generation === mutationGeneration.current &&
        recovery &&
        "acceptedResponseId" in recovery
      ) {
        try {
          const state = await loadRideDiscoveryPages(
            (cursor) => api.listRequestResponses(requestId, cursor),
            pageDepth.current,
          );
          if (generation !== mutationGeneration.current) return;
          setResponses(state.items);
          setNextCursor(state.nextCursor);
          if (
            state.items.some(
              (row) => row.id === recovery.acceptedResponseId && row.status === "ACCEPTED",
            )
          ) {
            setActionError("");
            onAccepted?.();
            onChanged();
            return;
          }
        } catch {
          // Keep the original mutation failure when authoritative readback also fails.
        }
        if (generation === mutationGeneration.current)
          setActionError(protectedError(reason, failure));
      } else if (
        generation === mutationGeneration.current &&
        recovery &&
        "reconcileDriverResponse" in recovery
      ) {
        try {
          const state = await api.getMyRequestResponse(requestId);
          if (generation !== mutationGeneration.current) return;
          setDriverState(state);
          if (state.response) {
            setActionError("");
            onChanged();
            return;
          }
        } catch {
          // Readback failure leaves the original mutation error visible.
        }
        if (generation === mutationGeneration.current)
          setActionError(protectedError(reason, failure));
      } else if (generation === mutationGeneration.current)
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
              {response.status === "ACCEPTED" ? (
                <RideDriverCardButton
                  context={{ kind: "REQUEST_RESPONSE", responseId: response.id }}
                />
              ) : null}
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
                      { acceptedResponseId: response.id },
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
            {response.status === "ACCEPTED" && !selectionLive && openRideHref ? (
              <a className="ride-link" href={openRideHref}>
                Open Ride
              </a>
            ) : null}
            {response.status === "ACCEPTED" && selectionLive ? (
              <RideCoordinationCard
                product={rideLabel ?? RIDE_REQUEST_LABEL}
                viewer="Passenger"
                statusLabel="Accepted"
                timeLabel="Requested departure"
                time={departureAt}
                counterpartLabel="Your driver"
                counterpartName={driverLabel(response)}
                controls={
                  <>
                    <button
                      className="ride-button"
                      type="button"
                      disabled={busy || !loaded}
                      onClick={() =>
                        void run(
                          () =>
                            response.meetingPointShared
                              ? api.revokeRequestMeetingPoint(requestId, response.id)
                              : api.shareRequestMeetingPoint(requestId, response.id),
                          response.meetingPointShared
                            ? "Unable to stop sharing your pickup"
                            : "Unable to share your pickup",
                        )
                      }
                    >
                      {response.meetingPointShared
                        ? "Stop sharing my pickup"
                        : "Share my pickup with this driver"}
                    </button>
                    <button
                      className="ride-button"
                      type="button"
                      disabled={busy || !loaded}
                      onClick={() =>
                        void run(
                          () =>
                            response.passengerConfirmedPickupAt
                              ? api.clearRequestPickup(requestId, response.id)
                              : api.confirmRequestPickup(requestId, response.id),
                          "Unable to update your pickup confirmation",
                        )
                      }
                    >
                      {response.passengerConfirmedPickupAt ? "Undo picked up" : "I was picked up"}
                    </button>
                  </>
                }
                whistle={<RideRequestResponseWhistleBoard responseId={response.id} />}
              />
            ) : null}
          </article>
        ))}
        {loaded && !responses.length && !loadError ? (
          <p className="muted">No drivers have responded yet.</p>
        ) : null}
        {nextCursor && !loadError ? (
          <button
            className="ride-button"
            type="button"
            disabled={loadingMore || busy || !loaded}
            onClick={() => void loadMore()}
          >
            {loadingMore ? "Loading…" : "Show more drivers"}
          </button>
        ) : null}
      </section>
    );
  }

  const notice = closed && loaded && driverState?.selectionLive !== true ? closedNotice : null;
  if (!driverState)
    return loadError || notice ? (
      <>
        {notice}
        {errors}
      </>
    ) : null;
  if (driverState.response) {
    const outcome =
      closed && driverState.response.status === "OFFERED"
        ? { label: SAVED_RESPONSE_LABEL, detail: CLOSED_PENDING_DETAIL }
        : DRIVER_OUTCOME[driverState.response.status];
    return (
      <section className="ride-form panel">
        {notice}
        <p className="eyebrow">YOUR RESPONSE</p>
        <h2>{outcome.label}</h2>
        <p>{outcome.detail}</p>
        <p className="muted">
          Exact pickup details stay private until the passenger chooses to share them.
        </p>
        {driverState.selectionLive === true ? (
          <RideCoordinationCard
            product={rideDirectionLabel(driverState) ?? rideLabel ?? RIDE_REQUEST_LABEL}
            viewer="Driver"
            statusLabel="Accepted"
            timeLabel="Requested departure"
            time={driverState.requestedDepartureAt ?? departureAt}
            meetingPoint={
              <RideCoordinationMeetingPoint
                meetingPoint={driverState.sharedPickup ?? null}
                sharedLabel="Pickup"
                notSharedText="The passenger has not shared the pickup yet. Ask in the chat below."
              />
            }
            route={
              driverState.sharedPickup ? (
                <RideSharedPickupDirections
                  rideRequestId={requestId}
                  onAccessLost={() => {
                    setDriverState((state) => (state ? { ...state, sharedPickup: null } : state));
                    onChanged();
                  }}
                />
              ) : undefined
            }
            controls={
              <button
                className="ride-button"
                type="button"
                disabled={busy || !loaded}
                onClick={() => {
                  const mine = driverState.response;
                  if (!mine) return;
                  void run(
                    () =>
                      mine.driverConfirmedPickupAt
                        ? api.clearRequestPickup(requestId, mine.id)
                        : api.confirmRequestPickup(requestId, mine.id),
                    "Unable to update your pickup confirmation",
                  );
                }}
              >
                {driverState.response.driverConfirmedPickupAt ? "Undo picked up" : "Picked up"}
              </button>
            }
            whistle={<RideRequestResponseWhistleBoard responseId={driverState.response.id} />}
          />
        ) : null}
        {errors}
      </section>
    );
  }
  if (closed || !driverState.canRespond || !loaded || loadError)
    return loadError || notice ? (
      <>
        {notice}
        {errors}
      </>
    ) : null;
  return (
    <section className="ride-form panel">
      <p className="eyebrow">GIVE A LIFT</p>
      <p className="muted">The passenger chooses one driver. Exact pickup details stay private.</p>
      {errors}
      <button
        className="ride-button ride-button--primary"
        type="button"
        disabled={busy}
        onClick={() =>
          void run(() => api.respondToRequest(requestId), "Unable to offer a lift", {
            reconcileDriverResponse: true,
          })
        }
      >
        Offer a lift
      </button>
    </section>
  );
}

/** Whether the Request is still open for matching, using the stored expiry rather than worker timing. */
function requestStateLabel(request: PublicRideRequest, now: number, selected: boolean): string {
  // A live selection outlasts the original expiry: it ends when the owner fulfils or cancels.
  if (
    !selected &&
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
  const selected = response.status === "ACCEPTED" && request.status === "MATCHED";
  const direction = rideDirectionLabel(request);
  // A pending response on a Request that has closed needs nothing from the driver any more.
  const closedPending = response.status === "OFFERED" && !open;
  const body = (
    <>
      <span className="ride-recent-card__avatar" aria-hidden="true">
        <RideHistoryIcon />
      </span>
      <span className="ride-recent-card__body">
        <strong>{destinationLabel(request.destination)}</strong>
        {direction ? <span>{direction}</span> : null}
        <span>
          {closedPending ? CLOSED_PENDING_LABEL : DRIVER_OUTCOME[response.status].label} ·{" "}
          {requestStateLabel(request, now, selected)}
        </span>
        <span>
          {formatRideTime(request.desiredDepartureAt)} · {request.passengerCount} passenger
          {request.passengerCount === 1 ? "" : "s"} from {request.pickupAreaLabel}
        </span>
      </span>
    </>
  );
  // The server decides where this Request can be opened for this driver (null when nowhere), and a
  // closed Request has left the detail route, so history stays visible without a broken link.
  return (open || selected) && response.detailHref ? (
    <a className="ride-recent-card" href={response.detailHref}>
      {body}
    </a>
  ) : (
    <article className="ride-recent-card">{body}</article>
  );
}
