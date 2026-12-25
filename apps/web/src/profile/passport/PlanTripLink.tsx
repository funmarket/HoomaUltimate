import { Link } from "react-router-dom";
import { ChevronRightIcon } from "@hooma/frontend/profile";
import { DriverCarIcon } from "@hooma/frontend/entries/driver-card";
import { useProfileText } from "../use-profile-text";

/** Asks this driver, and nobody else, for a Ride. */
export function PlanTripLink({ username }: { readonly username: string }) {
  const { t } = useProfileText();
  return (
    <Link className="passport-trip" to={`/rides/request?driver=${encodeURIComponent(username)}`}>
      <span className="passport-trip__route" aria-hidden="true">
        <DriverCarIcon />
        <svg className="passport-trip__path" viewBox="0 0 66 42" focusable="false">
          <path d="M2 36h14q8 0 10-7t10-7h6q8 0 10-7" />
          <path
            className="passport-trip__pin"
            d="M57 1a8 8 0 0 1 8 8c0 6-8 14-8 14s-8-8-8-14a8 8 0 0 1 8-8zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"
          />
        </svg>
      </span>
      <strong>{t("planATripWithMe")}</strong>
      <ChevronRightIcon className="passport-trip__arrow" aria-hidden="true" />
    </Link>
  );
}
