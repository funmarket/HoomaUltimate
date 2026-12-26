import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RideRequestCommunityInteraction } from "@hooma/contracts/ride-community-interaction";
import type { PublicRideRequest, RideRequestForOwner } from "@hooma/contracts/rides";
import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../../context";
import { HoomaApiError, type HoomaTransport } from "../../http";
import { createRideApi } from "../api";
import { getRideRequestCommunityInteraction } from "../community-interaction-api";
import {
  isCurrentRideOperation,
  nextRideDiscoveryRefreshDelay,
  startRideLifecycleRefresh,
} from "../ride-discovery-refresh";
import { errorMessage, isDriverSelectionRequest } from "../ride-view-model";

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

export type RequestDetail = ReturnType<typeof useRequestDetail>;

/** One Request as this viewer may read it, and what its owner may do with it. */
export function useRequestDetail({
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

  const ownerItem = isOwner && item ? (item as RideRequestForOwner) : null;
  const pickupLocation = ownerItem?.pickupLocation;
  const requestUnexpired = item !== null && Date.parse(item.expiresAt) > Date.now();
  const driverSelection = ownerItem !== null && isDriverSelectionRequest(ownerItem);
  // A driver-selection Request is MATCHED only through its selected driver, who stays live until the
  // owner fulfils or cancels, even past the original expiry. Nothing else outlasts expiry.
  const selectionLive = driverSelection && item?.status === "MATCHED";
  return {
    contextIdentity,
    item,
    isOwner,
    ownerItem,
    loading:
      loading ||
      (displayedContextIdentity.current !== null &&
        displayedContextIdentity.current !== contextIdentity),
    busy,
    error,
    ownerReadFailed,
    unavailable,
    refreshToken,
    retry: () => setRefreshToken((value) => value + 1),
    update,
    privatePickupPoint:
      displayedContextIdentity.current === contextIdentity &&
      authorizedOwnerApi.current === api &&
      ownerItem?.endpointPolicy === "CURRENT_LOCATION_PICKUP" &&
      isGeographicCoordinates(pickupLocation)
        ? pickupLocation
        : null,
    requestUnexpired,
    driverSelection,
    selectionLive,
    canEdit: isOwner && item?.status === "OPEN" && requestUnexpired,
    canUpdateLifecycle:
      isOwner &&
      ((requestUnexpired && (item?.status === "OPEN" || item?.status === "MATCHED")) ||
        selectionLive),
    /** The Request's own conversation, while this viewer's community may still see it. */
    whistleRoom:
      communityRoom?.transport === transport &&
      item?.status === "OPEN" &&
      requestUnexpired &&
      Date.parse(communityRoom.expiresAt) > Date.now()
        ? communityRoom.interaction
        : null,
  };
}
