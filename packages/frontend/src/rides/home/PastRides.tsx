import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CarFront, History } from "lucide-react";
import { useHoomaFrontend } from "../../context";
import { useIdentityScope } from "../../identity-scope";
import { createRideApi } from "../api";
import { useRideText } from "../use-ride-text";
import { pastRides, type PastRide } from "./past-rides";

/** The member's past routes in one sideways row. Another account never sees the previous one's. */
export function PastRides() {
  const scope = useIdentityScope();
  return scope === null ? null : <PastRideRow key={scope ?? "anonymous"} />;
}

/** A tap opens the ordinary form with that route filled in. Nothing is created until it is sent. */
function PastRideRow() {
  const { t, language } = useRideText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [rides, setRides] = useState<readonly PastRide[]>([]);

  useEffect(() => {
    let active = true;
    // Suggestions are a convenience: when they cannot be read the page simply shows none.
    void api
      .getMyRides({ limit: 20 })
      .then((mine) => {
        if (active) setRides(pastRides(mine, Date.now()));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api]);

  if (!rides.length) return null;
  const day = new Intl.DateTimeFormat(language === "en" ? undefined : language, {
    month: "short",
    day: "numeric",
  });
  return (
    <ul className="ride-past" aria-label={t("pastRides")}>
      {rides.map((ride) => (
        <li key={ride.key}>
          <Link className="ride-past__item" to={ride.href}>
            {ride.role === "DRIVER" ? (
              <CarFront role="img" aria-label={t("shareSeat")} />
            ) : (
              <History role="img" aria-label={t("requestRide")} />
            )}
            <span className="ride-past__text">
              <strong dir="auto">{ride.destination}</strong>
              <span dir="auto">
                {t("from", { area: ride.origin })} · {day.format(new Date(ride.departureAt))}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
