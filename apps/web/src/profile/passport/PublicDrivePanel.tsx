import { useEffect, useMemo, useState } from "react";
import type { RideDriverPublicProfile } from "@hooma/contracts/rides";
import {
  CarIcon,
  createRideApi,
  resolveApiPathUrl,
  useHoomaFrontend,
} from "@hooma/frontend/profile";
import { ProfileIcon } from "../ProfileArtwork";
import { useProfileText } from "../use-profile-text";

/** What a driver chose to show. Nothing appears when they show nothing or Ride is unavailable. */
export function PublicDrivePanel({ username }: { readonly username: string }) {
  const { t } = useProfileText();
  const { transport } = useHoomaFrontend();
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const [ride, setRide] = useState<RideDriverPublicProfile | null>(null);

  useEffect(() => {
    let active = true;
    void rideApi.getPublicDriverProfile(username).then(
      (value) => {
        if (active) setRide(value);
      },
      () => {
        if (active) setRide(null);
      },
    );
    return () => {
      active = false;
    };
  }, [rideApi, username]);

  if (!ride?.driverStatus && !ride?.vehicle) return null;
  const { vehicle, driverStatus } = ride;
  return (
    <section className="profile-driver-entry" aria-label={t("driveWithHooma")}>
      <header className="profile-panel-heading">
        <CarIcon aria-hidden="true" />
        <div>
          <h2>{t("driveWithHooma")}</h2>
        </div>
      </header>
      <div className="profile-drive-details">
        {vehicle ? (
          <div className="profile-vehicle-summary">
            <span className="profile-vehicle-summary__photo">
              {vehicle.photoUrl ? (
                <img
                  src={resolveApiPathUrl(vehicle.photoUrl, transport.baseUrl) ?? undefined}
                  alt={t("vehicle")}
                  loading="lazy"
                />
              ) : (
                <CarIcon aria-hidden="true" />
              )}
            </span>
            <div>
              <span>{t("vehicle")}</span>
              <strong className="profile-vehicle-summary__link">
                {vehicle.make} {vehicle.model}
              </strong>
              <p>{[vehicle.year, vehicle.color].filter(Boolean).join(" • ")}</p>
            </div>
          </div>
        ) : null}
        {driverStatus ? (
          <div className="profile-drive-status">
            <h3>
              <ProfileIcon name="rating" /> Ride Driver Status
            </h3>
            <span className="profile-drive-status__label" data-active="true">
              ✓ {t("rideDriver")}
            </span>
            <p>{t("basedOnPastRideActivity")}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
