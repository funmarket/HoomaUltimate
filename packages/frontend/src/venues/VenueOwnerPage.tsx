import { useLocation, useSearchParams } from "react-router-dom";
import { venuesPath } from "./venue-paths";
import { useVenuesText } from "./use-venues-text";
import { JoinedVenueOpenMatches, VenueDeepOpenMatch } from "./VenueOpenMatches";
import { VenueBookingList, VenueDeepBooking } from "./VenueBookingList";
import { VenueOwnerListings } from "./VenueOwnerListings";
import { VenueHostRequests } from "./VenueHostRequests";
import { PlacesListingsSheet } from "../places/PlacesListingsSheet";

export function VenueOwnerPage() {
  const { t } = useVenuesText();
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const createdDraft = (state as { newPlaceDraft?: boolean } | null)?.newPlaceDraft === true;
  const booking = params.get("booking");
  const match = params.get("match");
  const view = booking || match ? "bookings" : params.get("view");
  const current = view === "bookings" || view === "incoming" ? view : "listings";
  return (
    <PlacesListingsSheet
      title={t("workspace")}
      note={t("workspaceIntro")}
      placesLabel={t("myPlaces")}
      listingsLabel={t("venueListings")}
      closeLabel={t("closeFlow")}
      active="listings"
      backTo={venuesPath}
    >
      {createdDraft && current === "listings" ? (
        <p role="status">{t("placeAndListingDraft")}</p>
      ) : null}
      <div className="venues-owner-tabs">
        <button
          type="button"
          className="hooma-touch-action"
          aria-pressed={current === "listings"}
          onClick={() => setParams({ view: "listings" })}
        >
          {t("listingsTab")}
        </button>
        <button
          type="button"
          className="hooma-touch-action"
          aria-pressed={current !== "listings"}
          onClick={() => setParams({ view: "bookings" })}
        >
          {t("bookingsTab")}
        </button>
      </div>
      {current !== "listings" ? (
        <div className="venues-owner-tabs">
          <button
            type="button"
            className="hooma-touch-action"
            aria-pressed={current === "bookings"}
            onClick={() => setParams({ view: "bookings" })}
          >
            {t("myBookings")}
          </button>
          <button
            type="button"
            className="hooma-touch-action"
            aria-pressed={current === "incoming"}
            onClick={() => setParams({ view: "incoming" })}
          >
            {t("incoming")}
          </button>
        </div>
      ) : null}
      {booking ? (
        <VenueDeepBooking key={booking} id={booking} />
      ) : current === "listings" ? (
        <>
          <VenueHostRequests highlighted={params.get("hosting")} />
          <VenueOwnerListings highlighted={params.get("listing")} />
        </>
      ) : match ? (
        <VenueDeepOpenMatch key={match} id={match} />
      ) : (
        <>
          <VenueBookingList key={current} owner={current === "incoming"} />
          {current === "bookings" ? <JoinedVenueOpenMatches /> : null}
        </>
      )}
    </PlacesListingsSheet>
  );
}
