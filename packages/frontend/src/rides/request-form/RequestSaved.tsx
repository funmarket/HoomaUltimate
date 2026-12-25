import { Link } from "react-router-dom";
import type { RideRequestForOwner } from "@hooma/contracts/rides";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { RideCompensationBadge } from "../RideCompensationBadge";
import { destinationLabel } from "../ride-view-model";

/** What the passenger sees once a request is stored. */
export function RequestSaved({
  request,
  editing,
  createAnotherHref,
}: {
  readonly request: RideRequestForOwner;
  readonly editing: boolean;
  readonly createAnotherHref: string;
}) {
  const { t, language } = useHoomaTranslation();
  return (
    <section className="ride-created panel">
      <p className="eyebrow">{editing ? "RIDE REQUEST UPDATED" : "RIDE REQUEST CREATED"}</p>
      <h2>{destinationLabel(request.destination)}</h2>
      <RideCompensationBadge terms={request.compensationTerms} mode="request" />
      <p>
        {request.audience.scope === "COMMUNITY"
          ? t("rideSharing.requestShared", {
              count: request.audience.communities.length.toLocaleString(
                language === "ar" ? "ar-u-nu-latn" : language,
              ),
            })
          : request.audience.scope === "DRIVER"
            ? `${request.audience.driver?.displayName ?? "The driver"} has been asked. Only they can see this request.`
            : t("rideSharing.requestSaved")}
      </p>
      <p>
        {editing
          ? "Your changes are saved."
          : `Your request is live from ${request.pickupAreaLabel}. You can review or edit it in My Rides.`}
      </p>
      <div className="ride-actions">
        <Link className="ride-action ride-action--primary" to="/rides/mine">
          Back to My Rides
        </Link>
        {!editing ? (
          <Link className="ride-action" to={createAnotherHref}>
            Create another
          </Link>
        ) : null}
      </div>
    </section>
  );
}
