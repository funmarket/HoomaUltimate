import { useLayoutEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { createProfileApi, createRideApi, useHoomaFrontend } from "@hooma/frontend/profile";
import { useAccount } from "../account/AccountProvider";
import { DRIVER_REGISTRATION_PATH } from "./driver-registration-path";
import { RideDriverVehicleEditor } from "./RideDriverVehicleEditor";
import { DriverDisplayPolicyConsent } from "./DriverDisplayPolicyConsent";

export function DriverRegistrationPage() {
  const { transport, authenticationHref } = useHoomaFrontend();
  const { me, loading, error, refresh } = useAccount();
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  const signInHref =
    !me && !loading && !error ? authenticationHref(DRIVER_REGISTRATION_PATH) : null;

  return (
    <div className="driver-registration-screen hooma-lane--content">
      <nav className="driver-registration-screen__breadcrumb" aria-label="Driver Card navigation">
        <Link to="/profile">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m12 5-7 7 7 7M5 12h14" />
          </svg>
          Profile
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Create Driver Card</span>
      </nav>
      {me ? (
        <>
          <RideDriverVehicleEditor key={me.id} rideApi={rideApi} profileApi={profileApi} />
          <DriverDisplayPolicyConsent key={me.id} rideApi={rideApi} />
        </>
      ) : loading ? (
        <p role="status">Opening Driver Card…</p>
      ) : error ? (
        <p role="alert">
          Unable to load your HOOMA account.{" "}
          <button type="button" onClick={() => void refresh()}>
            Try again
          </button>
        </p>
      ) : (
        <p>
          Sign in to manage your Driver Card. {signInHref ? <a href={signInHref}>Sign in</a> : null}
        </p>
      )}
    </div>
  );
}
