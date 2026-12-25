import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { RideDriverProfileMine } from "@hooma/contracts/rides";
import {
  CarIcon,
  ChevronRightIcon,
  createRideApi,
  createRidePhoneApi,
  useHoomaFrontend,
} from "@hooma/frontend/profile";
import { DRIVER_REGISTRATION_PATH } from "./driver-registration-path";
import { ProfileIcon } from "./ProfileArtwork";

export function ProfileVehicleSummary({ showStatus }: { showStatus: boolean }) {
  const { transport } = useHoomaFrontend();
  const ride = useMemo(() => createRideApi(transport), [transport]);
  const [result, setResult] = useState<RideDriverProfileMine | null>(null);
  const [error, setError] = useState(false);
  const [photo, setPhoto] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [phone, setPhone] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void createRidePhoneApi(transport)
      .status(controller.signal)
      .then(
        (status) => setPhone(status.phone),
        () => undefined,
      );
    return () => controller.abort();
  }, [transport]);

  useEffect(() => {
    let active = true;
    let photoUrl: string | undefined;
    void ride.getDriverProfile().then(
      (value) => {
        if (!active) return;
        setResult(value);
        setPhoto("");
        if (value.profile?.photoMediaId) {
          void ride.getDriverProfilePhoto().then(
            (photo) => {
              if (!active) return;
              photoUrl = URL.createObjectURL(photo);
              setPhoto(photoUrl);
            },
            () => undefined,
          );
        }
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    };
  }, [ride, attempt]);

  const vehicle = result?.profile;
  return (
    <>
      <div className="profile-vehicle-summary">
        <Link
          className="profile-vehicle-summary__photo"
          to={`${DRIVER_REGISTRATION_PATH}#vehicle-details`}
          aria-label="Edit my vehicle"
        >
          {photo ? <img src={photo} alt="Your default vehicle" /> : <CarIcon aria-hidden="true" />}
        </Link>
        <div>
          <span>My Vehicle</span>
          {error ? (
            <button
              className="profile-text-action"
              type="button"
              onClick={() => {
                setError(false);
                setAttempt((value) => value + 1);
              }}
            >
              Retry vehicle summary
            </button>
          ) : (
            <Link
              className="profile-vehicle-summary__link"
              to={`${DRIVER_REGISTRATION_PATH}#vehicle-details`}
            >
              <strong>
                {vehicle
                  ? `${vehicle.make} ${vehicle.model}`
                  : result
                    ? "Add vehicle"
                    : "Loading vehicle…"}
              </strong>
              <ChevronRightIcon aria-hidden="true" />
            </Link>
          )}
          {vehicle ? <p>{[vehicle.year, vehicle.color].filter(Boolean).join(" • ")}</p> : null}
          {phone ? <p>Call-back number: {phone}</p> : null}
        </div>
      </div>
      {showStatus ? (
        <div className="profile-drive-status">
          <h3>
            <ProfileIcon name="rating" /> Ride Driver Status
          </h3>
          <span className="profile-drive-status__label" data-active={result?.driverStatus}>
            {result
              ? result.driverStatus
                ? "✓ Ride Driver"
                : "No driver status"
              : error
                ? "Unavailable"
                : "Loading…"}
          </span>
          <p>
            Ride Rating <strong aria-label="Unavailable">—</strong>
          </p>
        </div>
      ) : null}
    </>
  );
}
