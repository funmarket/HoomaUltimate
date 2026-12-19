import { useEffect, useRef, useState } from "react";
import type { PublicRideRequest, RideContext } from "@hooma/contracts/rides";
import type { createRideApi } from "./api";
import { startRideLifecycleRefresh } from "./ride-discovery-refresh";
import { errorMessage } from "./ride-view-model";

/** The public Ride requests shown under a new request form, refreshed with the page lifecycle. */
export function useRideRequestPreview({
  api,
  editing,
  rideContext,
}: {
  readonly api: ReturnType<typeof createRideApi>;
  readonly editing: boolean;
  readonly rideContext: RideContext;
}) {
  const [publicRequests, setPublicRequests] = useState<PublicRideRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [previewError, setPreviewError] = useState("");
  const requestPreviewGeneration = useRef(0);

  useEffect(() => {
    if (editing) {
      setLoadingRequests(false);
      setPublicRequests([]);
      return;
    }
    let active = true;
    const generation = ++requestPreviewGeneration.current;
    setLoadingRequests(true);
    void api
      .listRequests({ limit: 10, context: rideContext })
      .then((page) => {
        if (active && generation === requestPreviewGeneration.current) {
          setPublicRequests(page.items);
          setPreviewError("");
        }
      })
      .catch((reason) => {
        if (active && generation === requestPreviewGeneration.current)
          setPreviewError(errorMessage(reason, "Recent Ride requests could not be loaded"));
      })
      .finally(() => {
        if (active && generation === requestPreviewGeneration.current) setLoadingRequests(false);
      });
    return () => {
      active = false;
    };
  }, [api, editing, rideContext]);

  useEffect(
    () =>
      startRideLifecycleRefresh(async () => {
        if (editing) return;
        const generation = ++requestPreviewGeneration.current;
        try {
          const page = await api.listRequests({ limit: 10, context: rideContext });
          if (generation === requestPreviewGeneration.current) {
            setPublicRequests(page.items);
            setPreviewError("");
            setLoadingRequests(false);
          }
        } catch (reason) {
          if (generation === requestPreviewGeneration.current) {
            setPreviewError(errorMessage(reason, "Recent Ride requests could not be refreshed"));
            setLoadingRequests(false);
          }
        }
      }),
    [api, editing, rideContext],
  );

  return { publicRequests, loadingRequests, previewError };
}
