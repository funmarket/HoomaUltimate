import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { venuesPath } from "./venue-paths";
import { useVenuesText } from "./use-venues-text";
import { JoinedVenueOpenMatches, VenueDeepOpenMatch } from "./VenueOpenMatches";
import { VenueBookingList, VenueDeepBooking } from "./VenueBookingList";
import { VenueOwnerListings } from "./VenueOwnerListings";
import { VenueHostRequests } from "./VenueHostRequests";
import { PlacesListingsSheet } from "../places/PlacesListingsSheet";
import { VenueSheet } from "./VenueSheet";
import { VenuesDirectoryPage } from "./VenuesDirectoryPage";
import { VenueWhistle } from "./venue-whistle";
import type { WhistleWindow } from "../arena/arena-context";

export function VenueOwnerPage({ Whistle }: { readonly Whistle?: WhistleWindow }) {
  return (
    <VenueWhistle.Provider value={Whistle}>
      <VenueOwnerScreens />
    </VenueWhistle.Provider>
  );
}

function VenueOwnerScreens() {
  const { t } = useVenuesText();
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const createdDraft = (state as { newPlaceDraft?: boolean } | null)?.newPlaceDraft === true;
  const booking = params.get("booking");
  const match = params.get("match");
  const navigate = useNavigate();
  const view = params.get("view");
  const incoming = view === "incoming";
  // The customer's own bookings are their own screen, not part of the owner workspace.
  if (booking || match || view === "bookings")
    return (
      <>
        <VenuesDirectoryPage />
        <VenueSheet
          back={Boolean(booking || match)}
          title={t(booking ? "bookingsTab" : "myBookings")}
          onClose={() => void navigate(venuesPath)}
        >
          {booking ? (
            <VenueDeepBooking key={booking} id={booking} />
          ) : match ? (
            <VenueDeepOpenMatch key={match} id={match} />
          ) : (
            <>
              <VenueBookingList owner={false} />
              <JoinedVenueOpenMatches />
            </>
          )}
        </VenueSheet>
      </>
    );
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
      {createdDraft && !incoming ? <p role="status">{t("placeAndListingDraft")}</p> : null}
      <div className="venues-owner-tabs">
        <button
          type="button"
          className="hooma-touch-action"
          aria-pressed={!incoming}
          onClick={() => setParams({ view: "listings" })}
        >
          {t("listingsTab")}
        </button>
        <button
          type="button"
          className="hooma-touch-action"
          aria-pressed={incoming}
          onClick={() => setParams({ view: "incoming" })}
        >
          {t("bookingsTab")}
        </button>
      </div>
      {incoming ? (
        <VenueBookingList owner />
      ) : (
        <>
          <VenueHostRequests highlighted={params.get("hosting")} />
          <VenueOwnerListings highlighted={params.get("listing")} />
        </>
      )}
    </PlacesListingsSheet>
  );
}
