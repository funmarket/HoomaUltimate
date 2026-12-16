import { useLayoutEffect, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { createProfileApi, createRideApi, useHoomaFrontend } from "@hooma/frontend/profile";
import { useAccount } from "../account/AccountProvider";
import { DRIVER_REGISTRATION_PATH } from "./driver-registration-path";
import { RideDriverVehicleEditor } from "./RideDriverVehicleEditor";
import { DriverDisplayPolicyConsent } from "./DriverDisplayPolicyConsent";
import { ProfileIcon } from "./ProfileArtwork";

export function DriverRegistrationPage() {
  const { hash } = useLocation();
  const { transport, authenticationHref } = useHoomaFrontend();
  const { me, loading, error, refresh } = useAccount();
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  useLayoutEffect(() => {
    if (hash === "#vehicle-details" && me) {
      document.getElementById("vehicle-details")?.scrollIntoView({ block: "start" });
    } else if (!hash) {
      window.scrollTo(0, 0);
    }
  }, [hash, me]);
  const signInHref =
    !me && !loading && !error ? authenticationHref(DRIVER_REGISTRATION_PATH) : null;

  return (
    <div className="driver-registration-screen hooma-lane--content">
      {me ? (
        <>
          <RideDriverVehicleEditor
            key={me.id}
            rideApi={rideApi}
            profileApi={profileApi}
            back={
              <Link className="profile-heading-back" to="/profile" aria-label="Back to My Profile">
                <ProfileIcon name="back" />
              </Link>
            }
          />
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
