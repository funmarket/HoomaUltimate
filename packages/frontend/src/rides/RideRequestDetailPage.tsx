import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRideRequest, RideRequestForOwner } from "@hooma/contracts/rides";
import type { OwnerRideV2Request, PublicRideV2Request } from "@hooma/contracts/ride-products";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createRideApi } from "./api";
import { rideProductCopy } from "./ride-product-presentation";
import { rideProductEditHref } from "./ride-product-form-navigation";
import { RideCompensationBadge } from "./RideCompensationBadge";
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
      reason.code === "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN")
  );
}

export function RideRequestDetailPage({
  requestId,
  version = "legacy",
  productCommunityId,
}: {
  readonly requestId: string;
  readonly version?: "legacy" | "v2";
  readonly productCommunityId?: string | null;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const communityId =
    version === "v2"
      ? (productCommunityId ?? null)
      : new URLSearchParams(window.location.search).get("community");
  const [item, setItem] = useState<
    PublicRideRequest | RideRequestForOwner | PublicRideV2Request | OwnerRideV2Request | null
  >(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const readGeneration = useRef(0);
  const ownerAuthorizationGeneration = useRef(0);
  const mutationGeneration = useRef(0);
  const currentItem = useRef(item);
  const currentIsOwner = useRef(isOwner);
  currentItem.current = item;
  currentIsOwner.current = isOwner;
  const contextIdentity = `${communityId ?? "public"}:${requestId}`;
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
    const reads = version === "v2" ? api.products : api;
    const communityRead =
      version === "v2" ? api.products.communityRequest : api.getCommunityRequest;
    const load = Promise.allSettled([
      communityId ? communityRead(communityId, requestId) : reads.getRequest(requestId),
      reads.manageRequest(requestId),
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
            displayedContextIdentity.current = contextIdentity;
            setError("");
            return;
          }
          const ownerDenied = isOwnerAccessDenied(ownerResult.reason);
          if (ownerDenied || publicResult.status === "fulfilled") {
            ownerAuthorizationGeneration.current++;
            mutationGeneration.current++;
            setBusy(false);
          }
          if (publicResult.status === "fulfilled") {
            setItem(publicResult.value);
            setIsOwner(false);
            displayedContextIdentity.current = contextIdentity;
            setError("");
            return;
          }

          const detailDenied = isDetailAccessDenied(publicResult.reason, communityId !== null);
          const cachedPathDenied =
            (ownerDenied && currentIsOwner.current) || (detailDenied && !currentIsOwner.current);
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
          // V2 public detail must not redirect a guest because its owner probe is denied.
          const message = errorMessage(
            version === "v2" ? publicResult.reason : reason,
            "Ride request could not be loaded",
          );
          setError(version === "v2" ? message : protectedError(reason, message));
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
  }, [api, communityId, contextIdentity, protectedError, requestId, refreshToken, version]);
  async function update(action: "match" | "complete" | "cancel") {
    if (version === "v2" && action !== "cancel") return;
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
            : version === "v2"
              ? await api.products.cancelRequest(requestId)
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
        {version === "v2" ? (
          <button
            type="button"
            className="ride-button"
            onClick={() => setRefreshToken((value) => value + 1)}
          >
            Retry
          </button>
        ) : null}
      </div>
    );
  const ownerItem = isOwner && "requesterUserId" in item ? item : null;
  const requestUnexpired = Date.parse(item.expiresAt) > Date.now();
  const canEdit = isOwner && item.status === "OPEN" && requestUnexpired;
  const canUpdateLifecycle =
    isOwner && requestUnexpired && (item.status === "OPEN" || item.status === "MATCHED");
  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        {error ? <p className="ride-state panel error">{error}</p> : null}
        <header className="ride-section-header panel">
          <p className="eyebrow">
            {"productId" in item ? rideProductCopy[item.productId].title : "RIDE REQUEST"} ·{" "}
            {item.status}
          </p>
          <h1>{destinationLabel(item.destination)}</h1>
          <p>Pickup area: {item.pickupAreaLabel}</p>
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
              {canEdit && version === "v2" ? (
                <a
                  className="hooma-outline-control"
                  href={rideProductEditHref("REQUEST", requestId)}
                >
                  Edit Ride request
                </a>
              ) : null}
              {canEdit && version === "legacy" ? (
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
                  {version === "legacy" ? (
                    <button
                      className="ride-button"
                      disabled={busy}
                      onClick={() => void update("complete")}
                    >
                      Mark fulfilled
                    </button>
                  ) : null}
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
          <a className="ride-button" href="/rides/mine">
            My Rides
          </a>
        </div>
      </section>
    </div>
  );
}
