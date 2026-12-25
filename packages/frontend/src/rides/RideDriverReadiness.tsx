import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createRideApi } from "./api";
import { createRidePhoneApi } from "./ride-phone-api";

type Missing = "card" | "phone" | null;

/**
 * Points a driver to the Driver Card when something needed for driving is missing. It shows nothing
 * to a ready driver: the card and number are confirmed once, not before each Ride.
 */
export function RideDriverReadiness() {
  const accountId = useIdentityScope();
  return <Readiness key={accountId ?? "guest"} />;
}

function Readiness() {
  const { transport } = useHoomaFrontend();
  const ride = useMemo(() => createRideApi(transport), [transport]);
  const phones = useMemo(() => createRidePhoneApi(transport), [transport]);
  const [missing, setMissing] = useState<Missing>(null);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      ride.getDriverRegistration(controller.signal),
      phones.status(controller.signal),
    ]).then(
      ([registration, status]) => {
        if (controller.signal.aborted) return;
        if (!registration.complete) setMissing("card");
        else if (status.available && !status.phone) setMissing("phone");
      },
      // The server still refuses an unready driver, so a failed read hides nothing that matters.
      () => undefined,
    );
    return () => controller.abort();
  }, [ride, phones]);

  if (!missing) return null;
  return (
    <section className="ride-form panel" aria-label="Before you drive">
      <p>
        {missing === "card"
          ? "Drivers need a Driver Card. You create it once."
          : "Confirm your number on your Driver Card. You do this once."}
      </p>
      <Link className="ride-action hooma-touch-action" to="/profile/driver-card/register">
        {missing === "card" ? "Create your Driver Card" : "Confirm your number"}
      </Link>
    </section>
  );
}
