import { RideVenueDirections } from "./RideVenueDirections";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { RideRequestCommunityInteraction } from "@hooma/contracts/ride-community-interaction";
import type { PublicRideRequest, RideRequestForOwner } from "@hooma/contracts/rides";
import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { HoomaApiError, type HoomaTransport } from "../http";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";
import { createRideApi } from "./api";
import { getRideRequestCommunityInteraction } from "./community-interaction-api";
import { RideWhistleBoard } from "../whistle/HoomaWhistleBoard";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { RideRequestDestinationMap } from "./RideRequestDestinationMap";
import {
  destinationLabel,
  errorMessage,
  formatRideTime,
  isDriverSelectionRequest,
  rideDirectionLabel,
} from "./ride-view-model";
import { RideContacts } from "./RideContacts";
import { RideRequestResponsePanel } from "./RideRequestResponses";
import {
  isCurrentRideOperation,
  nextRideDiscoveryRefreshDelay,
  startRideLifecycleRefresh,
} from "./ride-discovery-refresh";

function isOwnerAccessDenied(reason: unknown): boolean {
  return (
    reason instanceof HoomaApiError &&
    ((reason.status === 401 && reason.code === "AUTH_REQUIRED") ||
      (reason.status === 403 && reason.code === "RIDE_REQUEST_MANAGE_FORBIDDEN") ||
      (reason.status === 404 && reason.code === "RIDE_REQUEST_NOT_FOUND"))
  );
}

function isDetailAccessDenied(reason: unknown, communityScoped: boolean): boolean {
  if (!(reason instanceof HoomaApiError)) return false;
  return (
    (reason.status === 401 && reason.code === "AUTH_REQUIRED") ||
    (reason.status === 404 && reason.code === "RIDE_REQUEST_NOT_FOUND") ||
    (communityScoped &&
      reason.status === 403 &&
      reason.code === "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN")
  );
}

/** A read the server definitively refused or could not find, as opposed to a network or server fault. */
function isDefinitiveUnavailable(reason: unknown): boolean {
  return (
    reason instanceof HoomaApiError &&
    ((reason.status === 404 && reason.code === "RIDE_REQUEST_NOT_FOUND") ||
      (reason.status === 403 &&
        (reason.code === "RIDE_REQUEST_MANAGE_FORBIDDEN" ||
          reason.code === "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN")))
  );
}

export function RideRequestDetailPage({ requestId }: { readonly requestId: string }) {
  const scope = useIdentityScope();
  const [query] = useSearchParams();
  const communityId = query.get("community");
  const kind = query.get("kind") === "ATHLETES" ? "ATHLETES" : undefined;
  return (
    <RideRequestDetailContent
      key={JSON.stringify([scope, communityId, kind, requestId])}
      requestId={requestId}
      communityId={communityId}
      kind={kind}
      signedIn={scope != null}
    />
  );
}

function RideRequestDetailContent({
  requestId,
  communityId,
  kind,
  signedIn,
}: {
  readonly requestId: string;
  readonly communityId: string | null;
  readonly kind: "ATHLETES" | undefined;
  readonly signedIn: boolean;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [item, setItem] = useState<PublicRideRequest | RideRequestForOwner | null>(null);
  const [communityRoom, setCommunityRoom] = useState<{
    readonly interaction: RideRequestCommunityInteraction;
    readonly transport: HoomaTransport;
    readonly expiresAt: string;
  } | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [ownerReadFailed, setOwnerReadFailed] = useState(false);
  // Neither read can show this Request (for example it matched and left public discovery): the
  // signed-in driver may still own a saved response to it.
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const readGeneration = useRef(0);
  const ownerAuthorizationGeneration = useRef(0);
  const authorizedOwnerApi = useRef<typeof api | null>(null);
  const mutationGeneration = useRef(0);
  const currentItem = useRef(item);
  const currentIsOwner = useRef(isOwner);
  currentItem.current = item;
  currentIsOwner.current = isOwner;
  const contextIdentity = `${communityId ?? "public"}:${requestId}`;
  const currentContextIdentity = useRef(contextIdentity);
  currentContextIdentity.current = contextIdentity;
  const displayedContextIdentity = useRef<string | null>(null);
  // Invalidate obsolete reads and commands at the keyed account boundary, before passive cleanup.
  useLayoutEffect(
    () => () => {
      readGeneration.current++;
      mutationGeneration.current++;
      ownerAuthorizationGeneration.current++;
    },
    [],
  );
  useEffect(() => startRideLifecycleRefresh(() => setRefreshToken((value) => value + 1)), []);
  useEffect(() => {
    if (!communityRoom) return;
    const delay = nextRideDiscoveryRefreshDelay([communityRoom.expiresAt]);
    if (delay === null) return;
    const timeout = window.setTimeout(() => setCommunityRoom(null), delay);
    return () => window.clearTimeout(timeout);
  }, [communityRoom]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const generation = ++readGeneration.current;
    const isCurrentRead = () =>
      !signal.aborted &&
      isCurrentRideOperation(
        { resourceId: contextIdentity, generation },
        { resourceId: currentContextIdentity.current, generation: readGeneration.current },
      );
    const initialLoad = displayedContextIdentity.current !== contextIdentity;
    if (initialLoad) {
      setLoading(true);
      setItem(null);
      setIsOwner(false);
      setOwnerReadFailed(false);
      setUnavailable(false);
      setBusy(false);
      displayedContextIdentity.current = null;
    }
    setError("");
    const ownerRead = api.manageRequest(requestId, signal);
    const load = Promise.allSettled([
      communityId !== null
        ? api.getCommunityRequest(communityId, requestId, signal, kind)
        : api.getRequest(requestId, signal).catch(async (reason: unknown) => {
            // Not public: it may be a trip asked from this driver alone.
            if (!signedIn || !isDefinitiveUnavailable(reason)) throw reason;
            const owned = await ownerRead.then(
              () => true,
              () => false,
            );
            if (owned) throw reason;
            return api.getInvitedRequest(requestId, signal);
          }),
      ownerRead,
    ]);
    void load
      .then(([publicResult, ownerResult]) => {
        if (isCurrentRead()) {
          if (
            signedIn &&
            communityId !== null &&
            publicResult.status === "fulfilled" &&
            publicResult.value.status === "OPEN"
          ) {
            const { expiresAt } = publicResult.value;
            void getRideRequestCommunityInteraction(transport, communityId, requestId, signal, kind)
              .then((interaction) => {
                if (!isCurrentRead()) return;
                setCommunityRoom(
                  interaction.requestId === requestId && Date.parse(expiresAt) > Date.now()
                    ? { interaction, transport, expiresAt }
                    : null,
                );
              })
              .catch(() => {
                if (isCurrentRead()) setCommunityRoom(null);
              });
          } else {
            setCommunityRoom(null);
          }
          if (ownerResult.status === "fulfilled") {
            authorizedOwnerApi.current = api;
            setItem(ownerResult.value);
            setIsOwner(true);
            setOwnerReadFailed(false);
            setUnavailable(false);
            displayedContextIdentity.current = contextIdentity;
            setError("");
            return;
          }
          const ownerDenied = isOwnerAccessDenied(ownerResult.reason);
          setOwnerReadFailed(!ownerDenied || publicResult.status === "rejected");
          if (currentIsOwner.current) {
            ownerAuthorizationGeneration.current++;
            mutationGeneration.current++;
            setBusy(false);
          }
          if (publicResult.status === "fulfilled") {
            setItem(publicResult.value);
            setIsOwner(false);
            setUnavailable(false);
            displayedContextIdentity.current = contextIdentity;
            setError(
              ownerDenied ? "" : errorMessage(ownerResult.reason, "Unable to load owner controls"),
            );
            return;
          }

          const detailDenied = isDetailAccessDenied(publicResult.reason, communityId !== null);
          const cachedPathDenied = currentIsOwner.current || detailDenied;
          if (
            cachedPathDenied ||
            !currentItem.current ||
            displayedContextIdentity.current !== contextIdentity
          ) {
            setItem(null);
            setIsOwner(false);
            displayedContextIdentity.current = null;
          }
          const reason = ownerResult.reason;
          const closed =
            isDefinitiveUnavailable(reason) && isDefinitiveUnavailable(publicResult.reason);
          setUnavailable(closed);
          if (closed) {
            setOwnerReadFailed(false);
            setError("");
            return;
          }
          setError(
            protectedError(reason, errorMessage(reason, "Ride request could not be loaded")),
          );
        }
      })
      .finally(() => {
        if (isCurrentRead()) setLoading(false);
      });
    return () => controller.abort();
  }, [
    api,
    communityId,
    kind,
    contextIdentity,
    protectedError,
    requestId,
    refreshToken,
    signedIn,
    transport,
  ]);
  async function update(action: "match" | "complete" | "cancel") {
    const generation = ++mutationGeneration.current;
    const authorizationGeneration = ownerAuthorizationGeneration.current;
    const operationContext = contextIdentity;
    setBusy(true);
    setError("");
    try {
      const result =
        action === "match"
          ? await api.matchRequest(requestId)
          : action === "complete"
            ? await api.completeRequest(requestId)
            : await api.cancelRequest(requestId);
      if (
        isCurrentRideOperation(
          { resourceId: operationContext, generation },
          { resourceId: currentContextIdentity.current, generation: mutationGeneration.current },
        ) &&
        authorizationGeneration === ownerAuthorizationGeneration.current
      ) {
        readGeneration.current++;
        setItem(result);
        setIsOwner(true);
        displayedContextIdentity.current = operationContext;
        setError("");
        setLoading(false);
      }
    } catch (reason) {
      if (
        isCurrentRideOperation(
          { resourceId: operationContext, generation },
          { resourceId: currentContextIdentity.current, generation: mutationGeneration.current },
        ) &&
        authorizationGeneration === ownerAuthorizationGeneration.current
      )
        setError(protectedError(reason, "Unable to update Ride request"));
    } finally {
      if (
        currentContextIdentity.current === operationContext &&
        mutationGeneration.current === generation
      )
        setBusy(false);
    }
  }
  if (
    loading ||
    (displayedContextIdentity.current !== null &&
      displayedContextIdentity.current !== contextIdentity)
  )
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading Ride request…</p>
      </div>
    );
  const retry = () => setRefreshToken((value) => value + 1);
  const failure = error ? (
    <div className="ride-state panel error" role="alert">
      <p>{error}</p>
      {ownerReadFailed ? (
        <button className="ride-button" type="button" onClick={retry}>
          Retry
        </button>
      ) : null}
    </div>
  ) : null;
  if (!item && unavailable)
    return (
      <div className="hooma-lane--content">
        <section className="ride-page ride-form-page">
          <div className="ride-form panel">
            <Link className="ride-button" to="/rides/mine">
              My Rides
            </Link>
          </div>
          <RideRequestResponsePanel
            key={`${contextIdentity}:closed`}
            requestId={requestId}
            owner={false}
            closed
            closedNotice={
              <p className="ride-form panel">This Ride request is no longer open to view.</p>
            }
            canDecide={false}
            refreshToken={refreshToken}
            onChanged={retry}
          />
        </section>
      </div>
    );
  if (!item)
    return (
      <div className="hooma-lane--content">
        {failure ?? <p className="ride-state panel error">Ride request not found.</p>}
      </div>
    );
  const ownerItem = isOwner ? (item as RideRequestForOwner) : null;
  const pickupLocation = ownerItem?.pickupLocation;
  const privatePickupPoint =
    displayedContextIdentity.current === contextIdentity &&
    authorizedOwnerApi.current === api &&
    ownerItem?.endpointPolicy === "CURRENT_LOCATION_PICKUP" &&
    isGeographicCoordinates(pickupLocation)
      ? pickupLocation
      : null;
  const requestUnexpired = Date.parse(item.expiresAt) > Date.now();
  const driverSelection = ownerItem !== null && isDriverSelectionRequest(ownerItem);
  const directionLabel = rideDirectionLabel(item);
  const canEdit = isOwner && item.status === "OPEN" && requestUnexpired;
  // A driver-selection Request is MATCHED only through its selected driver, who stays live until the
  // owner fulfils or cancels, even past the original expiry. Nothing else outlasts expiry.
  const selectionLive = driverSelection && item.status === "MATCHED";
  const canUpdateLifecycle =
    isOwner &&
    ((requestUnexpired && (item.status === "OPEN" || item.status === "MATCHED")) || selectionLive);
  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        {failure}
        <header className="ride-section-header panel">
          <p className="eyebrow">RIDE REQUEST · {item.status}</p>
          <h1>{destinationLabel(item.destination)}</h1>
          {directionLabel ? <p className="muted">{directionLabel}</p> : null}
          <p>Pickup area: {item.pickupAreaLabel}</p>
        </header>
        <RideContacts
          kind="requests"
          rideId={requestId}
          refreshKey={`${item.status}:${refreshToken}`}
        />
        <div className="ride-form panel">
          <p>Departure: {formatRideTime(item.desiredDepartureAt)}</p>
          <p>
            {item.passengerCount} passenger{item.passengerCount === 1 ? "" : "s"}
          </p>
          <RideCompensationBadge terms={item.compensationTerms} mode="request" />
          {item.note ? <p>{item.note}</p> : null}
          {ownerItem?.pickupLocation ? (
            <p>Private pickup: {ownerItem.pickupLocation.label}</p>
          ) : null}
          {privatePickupPoint ? (
            <DeferredOsmRasterMap
              latitude={privatePickupPoint.latitude}
              longitude={privatePickupPoint.longitude}
              label="Private pickup point"
              tileFree
              failureFallback={<p className="osm-map-message">Private pickup map unavailable.</p>}
            />
          ) : null}
          <RideRequestDestinationMap location={item.destinationLocation} />
          {item.destinationLocation ? (
            <RideVenueDirections target={{ kind: "request", id: item.id }} />
          ) : null}
          {isOwner ? (
            <div className="ride-actions">
              {canEdit ? (
                <>
                  <Link
                    className="ride-button"
                    to={`/rides/requests/${encodeURIComponent(requestId)}/edit`}
                  >
                    Edit request
                  </Link>
                  {driverSelection ? null : (
                    <button
                      className="ride-button"
                      disabled={busy}
                      onClick={() => void update("match")}
                    >
                      Mark matched
                    </button>
                  )}
                </>
              ) : null}
              {canUpdateLifecycle ? (
                <>
                  <button
                    className="ride-button"
                    disabled={busy}
                    onClick={() => void update("complete")}
                  >
                    Mark fulfilled
                  </button>
                  <button
                    className="ride-button"
                    disabled={busy}
                    data-light-action="danger"
                    onClick={() => void update("cancel")}
                  >
                    Cancel request
                  </button>
                </>
              ) : null}
              {!requestUnexpired && item.status === "OPEN" ? (
                <p className="muted">
                  This Request has expired and is read-only while expiry processing completes.
                </p>
              ) : null}
            </div>
          ) : null}
          <Link className="ride-button" to="/rides/mine">
            My Rides
          </Link>
        </div>
        {!ownerReadFailed && (!isOwner || driverSelection) ? (
          <RideRequestResponsePanel
            key={`${contextIdentity}:${isOwner}`}
            requestId={requestId}
            owner={isOwner}
            canDecide={item.status === "OPEN" && requestUnexpired}
            selectionLive={selectionLive}
            departureAt={item.desiredDepartureAt}
            rideLabel={directionLabel}
            refreshToken={refreshToken}
            onChanged={retry}
          />
        ) : null}
        {communityRoom?.transport === transport &&
        item.status === "OPEN" &&
        requestUnexpired &&
        Date.parse(communityRoom.expiresAt) > Date.now() ? (
          <RideWhistleBoard
            rideRequestId={requestId}
            canCompose={communityRoom.interaction.canWhistle}
          />
        ) : null}
      </section>
    </div>
  );
}
