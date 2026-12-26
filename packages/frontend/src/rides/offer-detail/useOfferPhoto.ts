import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { PublicRideOffer } from "@hooma/contracts/rides";
import type { createRideApi } from "../api";

/** The vehicle photo: a private read for people of this Ride, the public address for everyone else. */
export function useOfferPhoto({
  api,
  offer,
  setOffer,
  authorized,
}: {
  readonly api: ReturnType<typeof createRideApi>;
  readonly offer: PublicRideOffer | null;
  readonly setOffer: Dispatch<SetStateAction<PublicRideOffer | null>>;
  readonly authorized: boolean;
}) {
  const [revision, setRevision] = useState(0);
  const [authorizedUrl, setAuthorizedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!authorized || !offer?.hasVehiclePhoto) {
      setAuthorizedUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    void api
      .getAuthorizedOfferPhoto(offer.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setAuthorizedUrl(objectUrl);
      })
      .catch(() => {
        if (active) setAuthorizedUrl(null);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, authorized, offer?.hasVehiclePhoto, offer?.id, revision]);

  return {
    url: !offer?.hasVehiclePhoto
      ? null
      : authorized
        ? authorizedUrl
        : `${api.offerPhotoUrl(offer.id)}?v=${revision}`,
    change(hasPhoto: boolean) {
      setOffer((current) => (current ? { ...current, hasVehiclePhoto: hasPhoto } : current));
      setRevision((value) => value + 1);
    },
  };
}
