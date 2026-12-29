import { useEffect, useMemo, useState } from "react";
import type { RideDriverCard } from "@hooma/contracts/rides";
import { createRideApi, useHoomaFrontend } from "@hooma/frontend/profile";
import { DriverLicence } from "@hooma/frontend/entries/driver-card";
import { useAccount } from "../../account/AccountProvider";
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
  const { transport } = useHoomaFrontend();
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const [card, setCard] = useState<RideDriverCard | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void rideApi.getProfileDriverCard(username, signedIn, controller.signal).then(
      (shown) => {
        if (!controller.signal.aborted) setCard(shown);
      },
      () => {
        // The profile stays available when Ride cannot answer.
      },
    );
    return () => controller.abort();
  }, [rideApi, username, signedIn]);

  if (card)
    return (
      <section className="passport-driver" aria-labelledby="passport-driver-name">
        <DriverLicence card={card} titleId="passport-driver-name" />
        {owner ? null : <PlanTripLink username={username} />}
      </section>
    );
  return null;
}
