import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRideRequest, RideRequestForOwner } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createRideApi } from "./api";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { RideDriveBackLink } from "./RideDriveBackLink";
import { RideLiftResponsePanel } from "./RideLiftResponsePanel";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";
import { isCurrentRideOperation, startRideLifecycleRefresh } from "./ride-discovery-refresh";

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
      (reason.code === "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN" ||
        reason.code === "RIDE_REQUEST_ATHLETES_FEED_FORBIDDEN"))
  );
}

export function RideRequestDetailPage({ requestId }: { readonly requestId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const searchParams = new URLSearchParams(window.location.search);
  const communityId = searchParams.get("community");
  // An exact Athletes target; a HOOMA target takes precedence and the two are never mixed.
  const athletesCommunityId = communityId ? null : searchParams.get("athletes");
  const [item, setItem] = useState<PublicRideRequest | RideRequestForOwner | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [manageUnavailable, setManageUnavailable] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const readGeneration = useRef(0);
  const ownerAuthorizationGeneration = useRef(0);
  const mutationGeneration = useRef(0);
  const currentItem = useRef(item);
  const currentIsOwner = useRef(isOwner);
  currentItem.current = item;
  currentIsOwner.current = isOwner;
  const contextIdentity = `${
    communityId ?? (athletesCommunityId ? `athletes-${athletesCommunityId}` : "public")
  }:${requestId}`;
  const currentContextIdentity = useRef(contextIdentity);
  currentContextIdentity.current = contextIdentity;
  const displayedContextIdentity = useRef<string | null>(null);
  useEffect(() => startRideLifecycleRefresh(() => setRefreshToken((value) => value + 1)), []);
  useEffect(() => {
    let active = true;
    const generation = ++readGeneration.current;
    const initialLoad = displayedContextIdentity.current !== contextIdentity;
    if (initialLoad) {
      setLoading(true);
      setItem(null);
      setIsOwner(false);
      setBusy(false);
      displayedContextIdentity.current = null;
    }
    setError("");
    const load = Promise.allSettled([
      communityId
        ? api.getCommunityRequest(communityId, requestId)
        : athletesCommunityId
          ? api.getAthletesCommunityRequest(athletesCommunityId, requestId)
          : api.getRequest(requestId),
      api.manageRequest(requestId),
    ]);
    void load
      .then(([publicResult, ownerResult]) => {
        if (
          active &&
          isCurrentRideOperation(
            { resourceId: contextIdentity, generation },
            { resourceId: currentContextIdentity.current, generation: readGeneration.current },
          )
        ) {
          if (ownerResult.status === "fulfilled") {
            setItem(ownerResult.value);
            setIsOwner(true);
            setManageUnavailable(false);
            displayedContextIdentity.current = contextIdentity;
            setError("");
            return;
          }
          // Owner controls and private fields come only from a successful protected read.
          // A denial is the normal public view; a transport or 5xx failure is a retryable
          // "management unavailable" state that never reveals owner controls.
          const ownerDenied = isOwnerAccessDenied(ownerResult.reason);
          ownerAuthorizationGeneration.current++;
          mutationGeneration.current++;
          setBusy(false);
          if (publicResult.status === "fulfilled") {
            setItem(publicResult.value);
            setIsOwner(false);
            setManageUnavailable(!ownerDenied);
            displayedContextIdentity.current = contextIdentity;
            setError("");
            return;
          }

          setManageUnavailable(false);
          const detailDenied = isDetailAccessDenied(
            publicResult.reason,
            communityId !== null || athletesCommunityId !== null,
          );
          const cachedPathDenied =
            currentIsOwner.current || (detailDenied && !currentIsOwner.current);
          if (
            cachedPathDenied ||
            !currentItem.current ||
            displayedContextIdentity.current !== contextIdentity
          ) {
            setItem(null);
            setIsOwner(false);
            displayedContextIdentity.current = null;
          }
          const reason = ownerDenied ? ownerResult.reason : publicResult.reason;
          setError(
            protectedError(reason, errorMessage(reason, "Ride request could not be loaded")),
          );
        }
      })
      .finally(() => {
        if (
          active &&
          isCurrentRideOperation(
            { resourceId: contextIdentity, generation },
            { resourceId: currentContextIdentity.current, generation: readGeneration.current },
          )
        )
          setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    api,
    athletesCommunityId,
    communityId,
    contextIdentity,
    protectedError,
    requestId,
    refreshToken,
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
  if (!item)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel error">{error || "Ride request not found."}</p>
        {error ? (
          <button className="ride-button" onClick={() => setRefreshToken((value) => value + 1)}>
            Try again
          </button>
        ) : null}
      </div>
    );
  const ownerItem = isOwner ? (item as RideRequestForOwner) : null;
  const requestUnexpired = Date.parse(item.expiresAt) > Date.now();
  const canEdit = isOwner && item.status === "OPEN" && requestUnexpired;
  const canUpdateLifecycle =
    isOwner && requestUnexpired && (item.status === "OPEN" || item.status === "MATCHED");
  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        {error ? <p className="ride-state panel error">{error}</p> : null}
        {manageUnavailable ? (
          <div className="ride-state panel warning" role="status">
            <p>Ride management couldn&apos;t load.</p>
            <button className="ride-button" onClick={() => setRefreshToken((value) => value + 1)}>
              Try again
            </button>
          </div>
        ) : null}
        <header className="ride-section-header panel">
          <RideDriveBackLink />
          <div className="ride-request-header-copy">
            <p className="eyebrow">RIDE REQUEST · {item.status}</p>
            <h1 dir="auto">{destinationLabel(item.destination)}</h1>
            <p dir="auto">Pickup area: {item.pickupAreaLabel}</p>
          </div>
        </header>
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
          {isOwner ? (
            <div className="ride-actions">
              {canEdit ? (
                <>
                  <a
                    className="ride-button"
                    href={`/rides/requests/${encodeURIComponent(requestId)}/edit`}
                  >
                    Edit request
                  </a>
                  <button
                    className="ride-button"
                    disabled={busy}
                    onClick={() => void update("match")}
                  >
                    Mark matched
                  </button>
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
          <RideLiftResponsePanel
            requestId={requestId}
            isOwner={isOwner}
            open={item.status === "OPEN" && requestUnexpired}
            onChanged={() => setRefreshToken((value) => value + 1)}
          />
          <a className="ride-button" href="/rides/mine">
            My Rides
          </a>
        </div>
      </section>
    </div>
  );
}
