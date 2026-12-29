import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { RideDriverCard } from "@hooma/contracts/rides";
import { useIdentityScope } from "../../identity-scope";
import type { createRideApi } from "../api";
import { useRideText } from "../use-ride-text";

export type TripDriver =
  | { readonly status: "loading" }
  | { readonly status: "unavailable" }
  | { readonly status: "ready"; readonly card: RideDriverCard };

/** The driver of "Plan a Trip With Me", read from their profile; null on an ordinary request. */
export function useTripDriver(
  api: ReturnType<typeof createRideApi>,
  username: string,
): TripDriver | null {
  const signedIn = useIdentityScope() !== null;
  const [driver, setDriver] = useState<TripDriver>({ status: "loading" });
  useEffect(() => {
    if (!username) return;
    const controller = new AbortController();
    void api.getProfileDriverCard(username, signedIn, controller.signal).then(
      (card) => {
        if (!controller.signal.aborted)
          setDriver(card ? { status: "ready", card } : { status: "unavailable" });
      },
      () => {
        if (!controller.signal.aborted) setDriver({ status: "unavailable" });
      },
    );
    return () => controller.abort();
  }, [api, signedIn, username]);
  return username ? driver : null;
}

/** Who the trip is asked from. */
export function TripDriverLine({
  driver,
  username,
}: {
  readonly driver: TripDriver;
  readonly username: string;
}) {
  const { t } = useRideText();
  if (driver.status === "unavailable")
    return (
      <p className="play-hint" role="alert">
        This driver cannot be asked for a trip right now.{" "}
        <Link to={`/profile/${encodeURIComponent(username)}`}>{t("backToDriverProfile")}</Link>
      </p>
    );
  const name = driver.status === "ready" ? driver.card.driver.displayName : `@${username}`;
  const face =
    driver.status === "ready"
      ? driver.card.displayPhotos.find((photo) => photo.slot === "FACE")
      : undefined;
  return (
    <p className="ride-asked-driver">
      {face ? <img src={face.url} alt="" width="48" height="48" /> : null}
      <span>
        <strong>{name}</strong>
        Only this driver sees your request and can accept it.
      </span>
    </p>
  );
}
