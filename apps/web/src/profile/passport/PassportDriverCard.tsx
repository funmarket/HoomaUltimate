import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { RideDriverCard } from "@hooma/contracts/rides";
import { createRideApi, useHoomaFrontend } from "@hooma/frontend/profile";
import { DriverLicence } from "@hooma/frontend/entries/driver-card";
import { useAccount } from "../../account/AccountProvider";
import { DRIVER_REGISTRATION_PATH } from "../driver-registration-path";
import { useProfileText } from "../use-profile-text";
import { PlanTripLink } from "./PlanTripLink";
import "./passport-driver-card.css";

/** A driver's card on their Passport. Members without one, or who do not show it, have nothing here. */
export function PassportDriverCard({
  username,
  owner,
}: {
  readonly username: string;
  readonly owner: boolean;
}) {
  const { me, loading } = useAccount();
  // A signed-out visitor reads the public card, so the read waits until the account is known.
  if (loading) return null;
  const signedIn = me !== null;
  return (
    <DriverCardSection
      key={`${username}:${String(signedIn)}`}
      username={username}
      owner={owner}
      signedIn={signedIn}
    />
  );
}

function DriverCardSection({
  username,
  owner,
  signedIn,
}: {
  readonly username: string;
  readonly owner: boolean;
  readonly signedIn: boolean;
}) {
  const { t } = useProfileText();
  const { transport } = useHoomaFrontend();
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const [card, setCard] = useState<RideDriverCard | null>(null);
  /** The owner finished a card that visitors cannot see yet. */
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const shown = await rideApi.getProfileDriverCard(username, signedIn, controller.signal);
      if (controller.signal.aborted) return;
      setCard(shown);
      if (shown || !owner) return;
      const registration = await rideApi.getDriverRegistration(controller.signal);
      if (!controller.signal.aborted) setHidden(registration.complete);
    })().catch(() => {
      // The Passport stays whole without its Driver Card when Ride cannot answer.
    });
    return () => controller.abort();
  }, [rideApi, username, signedIn, owner]);

  if (card)
    return (
      <section className="passport-driver" aria-labelledby="passport-driver-name">
        <DriverLicence card={card} titleId="passport-driver-name" />
        {owner ? null : <PlanTripLink username={username} />}
      </section>
    );
  if (!hidden) return null;
  return (
    <Link className="profile-context-link" to={DRIVER_REGISTRATION_PATH}>
      {t("showDriverCardOnPassport")}
    </Link>
  );
}
