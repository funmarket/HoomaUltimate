import { DRIVER_REGISTRATION_PATH } from "../../profile/driver-registration-path";
import { Suspense, useMemo } from "react";
import { lazyWithReload } from "@hooma/ui/lazy";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { PlayFlowBoundary } from "@hooma/frontend/play-opening";
import { canPopAppHistory, HoomaFrontendProvider, useHoomaFrontend } from "@hooma/frontend/shell";
import { AccountProvider, useAccount } from "../../account/AccountProvider";
import { RequireAccount } from "../../account/RequireAccount";
import { HomePage } from "../../home/HomePage";
import { createTelegramRuntime } from "../../telegram/runtime";
import { HoomaShell } from "../shell/HoomaShell";

const MyWhistleBoardPage = lazyWithReload(() =>
  Promise.all([
    import("@hooma/frontend/entries/whistle"),
    import("../../whistle/MyWhistleBoardPage"),
  ]).then(([, module]) => ({ default: module.MyWhistleBoardPage })),
);
const PlayRoute = lazyWithReload(() =>
  import("../../pages/PlayRoute").then((module) => ({
    default: module.PlayRoute,
  })),
);

const HoomaPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/communities").then((m) => ({
    default: m.HoomaPage,
  })),
);
const HoomaDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/communities").then((m) => ({
    default: m.HoomaDetailPage,
  })),
);
const HoomaEditPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/communities").then((m) => ({
    default: m.HoomaEditPage,
  })),
);
const CreateHoomaPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/communities").then((m) => ({
    default: m.CreateHoomaPage,
  })),
);
const TeamsPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/teams").then((m) => ({
    default: m.TeamsPage,
  })),
);
const CreateTeamPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/teams").then((m) => ({
    default: m.CreateTeamPage,
  })),
);
const TeamDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/teams").then((m) => ({
    default: m.TeamDetailPage,
  })),
);
const CoachControlRoomPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/teams").then((m) => ({
    default: m.CoachControlRoomPage,
  })),
);
const TeamEditPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/teams").then((m) => ({
    default: m.TeamEditPage,
  })),
);
const TeamLineupPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/teams").then((m) => ({
    default: m.TeamLineupPage,
  })),
);
const TeamGamePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/teams").then((m) => ({
    default: m.TeamGamePage,
  })),
);
const PlayRefereePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/events").then((m) => ({ default: m.PlayRefereePage })),
);
const RefereeCenterPage = lazyWithReload(() =>
  import("@hooma/frontend/referee-center").then((m) => ({ default: m.RefereeCenterPage })),
);
const PrivateRefereePage = lazyWithReload(() =>
  import("@hooma/frontend/private-referee").then((m) => ({
    default: m.PrivateRefereePage,
  })),
);
const TeamGameRefereePage = lazyWithReload(() =>
  import("@hooma/frontend/team-game-referee").then((m) => ({
    default: m.TeamGameRefereePage,
  })),
);
const TeamChallengePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/teams").then((m) => ({
    default: m.TeamChallengePage,
  })),
);
const TournamentsPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/tournaments").then((m) => ({
    default: m.TournamentsPage,
  })),
);
const TournamentDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/tournaments").then((m) => ({
    default: m.TournamentDetailPage,
  })),
);
const TournamentFullBracketPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/tournaments").then((m) => ({
    default: m.TournamentFullBracketPage,
  })),
);
const TournamentCoachingBoardPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/tournaments").then((m) => ({
    default: m.TournamentCoachingBoardPage,
  })),
);
const RidesPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/rides").then((m) => ({
    default: m.RidesPage,
  })),
);
const RideMinePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/rides").then((m) => ({
    default: m.RideMinePage,
  })),
);
const RideOfferCreatePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/rides").then((m) => ({
    default: m.RideOfferCreatePage,
  })),
);
const RideOfferDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/rides").then((m) => ({
    default: m.RideOfferDetailPage,
  })),
);
const RideOffersPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/rides").then((m) => ({
    default: m.RideOffersPage,
  })),
);
const RideRequestCreatePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/rides").then((m) => ({
    default: m.RideRequestCreatePage,
  })),
);
const RideRequestDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/rides").then((m) => ({
    default: m.RideRequestDetailPage,
  })),
);
const RideWherePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/rides").then((m) => ({
    default: m.RideWherePage,
  })),
);
const RideRequestsPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/rides").then((m) => ({
    default: m.RideRequestsPage,
  })),
);
const PitchPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/pitch").then((m) => ({
    default: m.PitchPage,
  })),
);
const PitchDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/pitch").then((m) => ({
    default: m.PitchDetailPage,
  })),
);
const PitchListingEditPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/pitch").then((m) => ({
    default: m.PitchListingEditPage,
  })),
);
const PitchBookingDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/pitch").then((m) => ({
    default: m.PitchBookingDetailPage,
  })),
);
const PitchSharedBookingPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/pitch").then((m) => ({
    default: m.PitchSharedBookingPage,
  })),
);
const PitchMyBookingsPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/pitch").then((m) => ({
    default: m.PitchMyBookingsPage,
  })),
);
const PitchAddPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/pitch").then((m) => ({
    default: m.PitchAddPage,
  })),
);
const PitchManagePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/pitch").then((m) => ({
    default: m.PitchManagePage,
  })),
);
const RequestCreatePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/requests").then((m) => ({
    default: m.RequestCreatePage,
  })),
);
const RequestDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/requests").then((m) => ({
    default: m.RequestDetailPage,
  })),
);
const RequestsPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/requests").then((m) => ({
    default: m.RequestsPage,
  })),
);
const DonationsPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/requests").then((m) => ({
    default: m.DonationsPage,
  })),
);
const DonationDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/requests").then((m) => ({
    default: m.DonationDetailPage,
  })),
);
const FundraisingPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/requests").then((m) => ({
    default: m.FundraisingPage,
  })),
);
const FundraiserDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/requests").then((m) => ({
    default: m.FundraiserDetailPage,
  })),
);
const PlacesPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/places").then((m) => ({
    default: m.PlacesPage,
  })),
);
const MyPlacesPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/places").then((m) => ({ default: m.MyPlacesPage })),
);
const PlaceDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/places").then((m) => ({
    default: m.PlaceDetailPage,
  })),
);
const AddPlacePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/places").then((m) => ({
    default: m.AddPlacePage,
  })),
);
const PlaceEditPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/places").then((m) => ({
    default: m.PlaceEditPage,
  })),
);
const VenuesDirectoryPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/venues-classes").then((m) => ({
    default: m.VenuesDirectoryPage,
  })),
);
const VenueDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/venues-classes").then((m) => ({
    default: m.VenueDetailPage,
  })),
);
const VenueListingPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/venues-classes").then((m) => ({
    default: m.VenueListingPage,
  })),
);
const VenuePlaceRegistrationPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/venues-classes").then((module) => ({
    default: module.VenuePlaceRegistrationPage,
  })),
);
const VenuePlaceEditPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/venues-classes").then((module) => ({
    default: module.VenuePlaceEditPage,
  })),
);
const VenueBookingPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/venues-classes").then((m) => ({
    default: m.VenueBookingPage,
  })),
);
const VenueOwnerPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/venues-classes").then((m) => ({
    default: m.VenueOwnerPage,
  })),
);

const AthletesPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/athletes").then((m) => ({
    default: m.AthletesPage,
  })),
);
const AthletesDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/athletes").then((m) => ({
    default: m.AthletesDetailPage,
  })),
);
const CreateAthletesPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/athletes").then((m) => ({
    default: m.CreateAthletesPage,
  })),
);
const GearUpPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/gear-up").then((m) => ({
    default: m.GearUpPage,
  })),
);
const AddGearUpShopPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/gear-up").then((m) => ({
    default: m.AddGearUpShopPage,
  })),
);
const GearUpShopDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/gear-up").then((m) => ({
    default: m.GearUpShopDetailPage,
  })),
);
const GearUpProductDetailPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/gear-up").then((m) => ({
    default: m.GearUpProductDetailPage,
  })),
);
const GearUpProductManagePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/gear-up").then((m) => ({
    default: m.GearUpProductManagePage,
  })),
);
const CreateEventPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/events").then((m) => ({
    default: m.CreateEventPage,
  })),
);
const EditEventPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/events").then((m) => ({
    default: m.EditEventPage,
  })),
);
const EventDetailPage = lazyWithReload(() =>
  import("../../pages/EventDetailRoute").then((m) => ({
    default: m.EventDetailRoutePage,
  })),
);
const EventSharedGamePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/events").then((m) => ({
    default: m.EventSharedGamePage,
  })),
);
const RefereeInvitePage = lazyWithReload(() =>
  import("@hooma/frontend/entries/events").then((m) => ({
    default: m.RefereeInvitePage,
  })),
);
const FormationBuilderPage = lazyWithReload(() =>
  import("../../pages/FormationBuilderRoute").then((m) => ({
    default: m.FormationBuilderRoutePage,
  })),
);
const CheckInPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/events").then((m) => ({
    default: m.CheckInPage,
  })),
);
const WatchPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/events").then((m) => ({
    default: m.WatchPage,
  })),
);
const BookingWhistleSheet = lazyWithReload(() =>
  import("../../whistle/BookingWhistleSheet").then((m) => ({ default: m.BookingWhistleSheet })),
);
const UserWhistleSheet = lazyWithReload(() =>
  import("../../profile/UserWhistleSheet").then((m) => ({ default: m.UserWhistleSheet })),
);
const UserCardSheet = lazyWithReload(() =>
  import("../../profile/UserCardSheet").then((m) => ({ default: m.UserCardSheet })),
);
const ArenaPage = lazyWithReload(() =>
  import("@hooma/frontend/entries/arena").then((m) => ({
    default: m.ArenaPage,
  })),
);

const InviteAccountCard = lazyWithReload(() =>
  import("../../auth/AuthApp").then((module) => ({ default: module.InviteAccountCard })),
);
const AuthApp = lazyWithReload(() =>
  import("../../auth/AuthApp").then((module) => ({ default: module.AuthApp })),
);
const TelegramAccountActivationPage = lazyWithReload(() =>
  import("../../auth/TelegramAccountActivationPage").then((module) => ({
    default: module.TelegramAccountActivationPage,
  })),
);
const AdminApp = lazyWithReload(() =>
  import("../../admin/AdminApp").then((module) => ({
    default: module.AdminApp,
  })),
);
const ProfilePage = lazyWithReload(() =>
  import("../../profile/ProfilePage").then((module) => ({
    default: module.ProfilePage,
  })),
);
const DriverRegistrationPage = lazyWithReload(() =>
  import("../../profile/DriverRegistrationPage").then((module) => ({
    default: module.DriverRegistrationPage,
  })),
);
const PublicProfilePage = lazyWithReload(() =>
  import("../../profile/PublicProfilePage").then((module) => ({
    default: module.PublicProfilePage,
  })),
);
const SettingsPage = lazyWithReload(() =>
  import("../../settings/SettingsPage").then((module) => ({
    default: module.SettingsPage,
  })),
);
const NotFoundPage = lazyWithReload(() =>
  import("../../pages/NotFoundPage").then((module) => ({
    default: module.NotFoundPage,
  })),
);

function requiredParam(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing route parameter ${name}`);
  return value;
}

function PublicProfileRoute() {
  const { username } = useParams();
  return <PublicProfilePage username={requiredParam("username", username)} />;
}

function ArenaRoute() {
  const { me, offlineOwnerId, loading, error } = useAccount();
  return (
    <ArenaPage
      me={me}
      offlineOwnerId={offlineOwnerId}
      accountLoading={loading}
      accountError={error}
      Whistle={UserWhistleSheet}
      PlayerCard={UserCardSheet}
      notFound={<NotFoundPage />}
    />
  );
}

function MyPlacesRoute() {
  const { me } = useAccount();
  return me ? <MyPlacesPage key={me.id} /> : null;
}

function AthletesHubRoute() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { authenticationHref } = useHoomaFrontend();
  const { me, loading, error } = useAccount();

  function createCommunity() {
    if (loading) return;
    if (me) {
      navigate("/athletes/new");
      return;
    }
    if (error) return;
    const href = authenticationHref("/athletes/new");
    if (href) navigate(href);
  }

  if (searchParams.get("tab") === "requests") {
    return <Navigate to="/requests" replace />;
  }
  // The hub opens on Venues & Classes; the Athletes tab names itself.
  if (!searchParams.get("tab")) return <Navigate to="/athletes/venues" replace />;

  return (
    <AthletesPage
      me={me}
      onCreateCommunity={createCommunity}
      createCommunityDisabled={loading || Boolean(error && !me)}
    />
  );
}

function AthletesDetailRoute() {
  const { athletesCommunityId } = useParams();
  const { me } = useAccount();
  return (
    <AthletesDetailPage
      key={`${athletesCommunityId}:${me?.id ?? "guest"}`}
      athletesCommunityId={requiredParam("athletesCommunityId", athletesCommunityId)}
    />
  );
}

function RequestDetailRoute() {
  const { requestId } = useParams();
  return <RequestDetailPage requestId={requiredParam("requestId", requestId)} />;
}

function DonationDetailRoute() {
  const { donationId } = useParams();
  return <DonationDetailPage donationId={requiredParam("donationId", donationId)} />;
}

function TeamDetailRoute() {
  const { teamId } = useParams();
  return <TeamDetailPage teamId={requiredParam("teamId", teamId)} />;
}

function TournamentDetailRoute() {
  const { tournamentId } = useParams();
  return <TournamentDetailPage tournamentId={requiredParam("tournamentId", tournamentId)} />;
}

function TournamentFixtureRoute() {
  const { tournamentId, matchId } = useParams();
  return (
    <TournamentDetailPage
      tournamentId={requiredParam("tournamentId", tournamentId)}
      matchId={requiredParam("matchId", matchId)}
    />
  );
}

function TournamentCoachingBoardRoute() {
  const { tournamentId, entryId } = useParams();
  const { me } = useAccount();
  // A new or signed-out account remounts the board, so no earlier viewer's data stays on screen.
  return (
    <TournamentCoachingBoardPage
      key={me?.id ?? "signed-out"}
      tournamentId={requiredParam("tournamentId", tournamentId)}
      entryId={requiredParam("entryId", entryId)}
    />
  );
}

function TournamentFullBracketRoute() {
  const { tournamentId } = useParams();
  return <TournamentFullBracketPage tournamentId={requiredParam("tournamentId", tournamentId)} />;
}

function TeamEditRoute() {
  const { teamId } = useParams();
  return <TeamEditPage teamId={requiredParam("teamId", teamId)} />;
}

function TeamLineupRoute() {
  const { teamId } = useParams();
  return <TeamLineupPage teamId={requiredParam("teamId", teamId)} />;
}

function TeamGameRoute() {
  const { gameId } = useParams();
  return <TeamGamePage gameId={requiredParam("gameId", gameId)} />;
}

function RefereeCenterRoute() {
  const { destination } = useParams();
  const { me, loading } = useAccount();
  if (!destination || !["desk", "calendar", "my-games", "record"].includes(destination))
    return <Navigate replace to="/referee/center/desk" />;
  if (loading && !me)
    return (
      <div className="hooma-lane--content">
        <p role="status">Loading…</p>
      </div>
    );
  const tab = destination as "desk" | "calendar" | "my-games" | "record";
  return (
    <RefereeCenterPage key={me?.id ?? "signed-out"} destination={tab} signedIn={Boolean(me)} />
  );
}

function PrivateRefereeRoute() {
  const { fixtureId } = useParams();
  const { me, loading } = useAccount();
  const id = requiredParam("fixtureId", fixtureId);
  if (loading && !me)
    return (
      <p className="status" role="status">
        Loading match…
      </p>
    );
  return (
    <Suspense fallback={<p className="status">Loading the Referee Board…</p>}>
      <PrivateRefereePage key={`${me?.id ?? "signed-out"}|${id}`} fixtureId={id} />
    </Suspense>
  );
}

function PlayRefereeRoute() {
  const { eventId } = useParams();
  const { me } = useAccount();
  const id = requiredParam("eventId", eventId);
  return (
    <Suspense fallback={<p className="status">Loading the Referee Board…</p>}>
      <PlayRefereePage key={`${me?.id ?? "signed-out"}|${id}`} eventId={id} />
    </Suspense>
  );
}

function TeamGameRefereeRoute() {
  const { gameId } = useParams();
  const { me } = useAccount();
  const id = requiredParam("gameId", gameId);
  return (
    <Suspense fallback={<p className="status">Loading the Referee Board…</p>}>
      <TeamGameRefereePage key={`${me?.id ?? "signed-out"}|${id}`} gameId={id} />
    </Suspense>
  );
}

function TeamChallengeRoute() {
  const { challengeId } = useParams();
  const { me } = useAccount();
  const id = requiredParam("challengeId", challengeId);
  return <TeamChallengePage key={`${me?.id ?? "signed-out"}|${id}`} challengeId={id} />;
}

function HoomaDetailRoute() {
  const { communityId } = useParams();
  return <HoomaDetailPage communityId={requiredParam("communityId", communityId)} />;
}

function HoomaEditRoute() {
  const { communityId } = useParams();
  return <HoomaEditPage communityId={requiredParam("communityId", communityId)} />;
}

function PlaceDetailRoute() {
  const { placeId } = useParams();
  return <PlaceDetailPage placeId={requiredParam("placeId", placeId)} />;
}

function GearUpShopDetailRoute() {
  const { placeId } = useParams();
  return <GearUpShopDetailPage placeId={requiredParam("placeId", placeId)} />;
}

function GearUpProductManageRoute() {
  const { placeId } = useParams();
  return <GearUpProductManagePage placeId={requiredParam("placeId", placeId)} />;
}

function GearUpProductDetailRoute() {
  const { productId } = useParams();
  return <GearUpProductDetailPage productId={requiredParam("productId", productId)} />;
}

function LegacyGearUpShopRoute() {
  const { placeId } = useParams();
  const encodedPlaceId = encodeURIComponent(requiredParam("placeId", placeId));
  return <Navigate to={`/athletes/gear-up/shops/${encodedPlaceId}`} replace />;
}

function LegacyGearUpProductRoute() {
  const { productId } = useParams();
  const encodedProductId = encodeURIComponent(requiredParam("productId", productId));
  return <Navigate to={`/athletes/gear-up/products/${encodedProductId}`} replace />;
}

function PlaceEditRoute() {
  const { placeId } = useParams();
  const id = requiredParam("placeId", placeId);
  return <PlaceEditPage key={id} placeId={id} />;
}

function PitchListingEditRoute() {
  const { search } = useLocation();
  const placeId = new URLSearchParams(search).get("placeId");
  return <PitchListingEditPage key={placeId} />;
}

function LegacyAddPlaceRoute() {
  const location = useLocation();
  if (new URLSearchParams(location.search).get("kind") === "PITCH") {
    return <Navigate to="/pitch/new" replace />;
  }
  return <AddPlacePage />;
}

function PitchDetailRoute() {
  const { placeId } = useParams();
  return <PitchDetailPage placeId={requiredParam("placeId", placeId)} />;
}

function PitchSharedBookingRoute() {
  const { token } = useParams();
  return <PitchSharedBookingPage token={requiredParam("token", token)} />;
}

function PitchBookingDetailRoute() {
  const { bookingId } = useParams();
  return <PitchBookingDetailPage bookingId={requiredParam("bookingId", bookingId)} />;
}

function EventDetailRoute() {
  const { eventId } = useParams();
  return <EventDetailPage eventId={requiredParam("eventId", eventId)} />;
}

function EventSharedGameRoute() {
  const { token } = useParams();
  return <EventSharedGamePage token={requiredParam("token", token)} />;
}

function EventEditRoute() {
  const { eventId } = useParams();
  return <EditEventPage eventId={requiredParam("eventId", eventId)} />;
}

function EventFormationRoute() {
  const { eventId } = useParams();
  return <FormationBuilderPage eventId={requiredParam("eventId", eventId)} />;
}

function EventChatRoute() {
  const { eventId } = useParams();
  // The match chat lives under the lineup; links to its former page open it there.
  return (
    <Navigate
      replace
      to={`/events/${encodeURIComponent(requiredParam("eventId", eventId))}/formation#match-chat`}
    />
  );
}

function EventCheckInRoute() {
  const { eventId } = useParams();
  return <CheckInPage eventId={requiredParam("eventId", eventId)} />;
}

function RideOfferDetailRoute() {
  const { offerId } = useParams();
  return <RideOfferDetailPage offerId={requiredParam("offerId", offerId)} />;
}

function RideOfferEditRoute() {
  const { offerId } = useParams();
  return <RideOfferCreatePage offerId={requiredParam("offerId", offerId)} />;
}

function RideRequestEditRoute() {
  const { requestId } = useParams();
  return <RideRequestCreatePage requestId={requiredParam("requestId", requestId)} />;
}

function RideRequestDetailRoute() {
  const { requestId } = useParams();
  return <RideRequestDetailPage requestId={requiredParam("requestId", requestId)} />;
}

function MatchdayRideRoute() {
  return <RidesPage context="MATCHDAY" />;
}

function AnywhereRideRoute() {
  return <RidesPage context="GENERAL" />;
}

function apiBaseUrl(): string {
  if (import.meta.env.DEV) {
    return import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";
  }
  return "";
}

/** Leaves a creation screen that is still loading: back to where it was opened, or to its section. */
function useLeaveTo(section: string) {
  const navigate = useNavigate();
  return () =>
    canPopAppHistory(window.history.state?.idx)
      ? navigate(-1)
      : navigate(section, { replace: true });
}

function CreateEventRoute() {
  const [params] = useSearchParams();
  const leave = useLeaveTo("/play");
  // Watch creation is an ordinary page.
  if (params.get("type") === "WATCH") return <CreateEventPage />;
  return (
    <PlayFlowBoundary onExit={leave}>
      <CreateEventPage />
    </PlayFlowBoundary>
  );
}

function TeamsControlRoute() {
  const [params] = useSearchParams();
  const leave = useLeaveTo("/teams");
  if (!params.get("challengedTeamId")?.trim()) return <CoachControlRoomPage />;
  return (
    <PlayFlowBoundary onExit={leave}>
      <CoachControlRoomPage />
    </PlayFlowBoundary>
  );
}

function HoomaRoutes() {
  const runtime = useMemo(() => createTelegramRuntime(), []);
  const transport = useMemo(() => {
    const actionAccountHref = (returnTo: string) =>
      runtime.initData
        ? `/account/create?returnTo=${encodeURIComponent(returnTo)}`
        : `/register?returnTo=${encodeURIComponent(returnTo)}`;

    return {
      baseUrl: apiBaseUrl(),
      credentials: "include" as const,
      getHeaders: () => (runtime.initData ? { authorization: `tma ${runtime.initData}` } : {}),
      authenticationHref: actionAccountHref,
      onAuthenticationRequired: () => {
        window.location.href = actionAccountHref(
          window.location.pathname + window.location.search + window.location.hash,
        );
      },
    };
  }, [runtime.initData]);
  const accountEntry = runtime.initData ? <TelegramAccountActivationPage /> : <AuthApp />;

  return (
    <HoomaFrontendProvider transport={transport}>
      <AccountProvider>
        <HoomaShell runtime={runtime}>
          <Suspense fallback={<p className="status">Loading…</p>}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/telegram" element={<HomePage />} />
              <Route path="/login" element={accountEntry} />
              <Route path="/register" element={accountEntry} />
              <Route path="/account/create" element={<TelegramAccountActivationPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/referee/center/:destination?" element={<RefereeCenterRoute />} />
              <Route path="/referee/private/:fixtureId" element={<PrivateRefereeRoute />} />
              <Route path={DRIVER_REGISTRATION_PATH} element={<DriverRegistrationPage />} />
              <Route path="/whistle" element={<MyWhistleBoardPage />} />
              <Route path="/profile/:username" element={<PublicProfileRoute />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/admin/*" element={<AdminApp />} />
              <Route path="/play" element={<PlayRoute />} />
              <Route path="/watch" element={<WatchPage />} />
              <Route path="/gear-up" element={<Navigate to="/athletes/gear-up" replace />} />
              <Route path="/gear-up/products/:productId" element={<LegacyGearUpProductRoute />} />
              <Route path="/gear-up/shops/:placeId" element={<LegacyGearUpShopRoute />} />
              <Route path="/pitch" element={<PitchPage />} />
              <Route path="/pitch/bookings" element={<PitchMyBookingsPage />} />
              <Route path="/pitch/bookings/:bookingId" element={<PitchBookingDetailRoute />} />
              <Route path="/pitch/shared/:token" element={<PitchSharedBookingRoute />} />
              <Route element={<RequireAccount />}>
                <Route path="/pitch/new" element={<PitchAddPage />} />
                <Route path="/rides/request" element={<RideRequestCreatePage />} />
                <Route path="/rides/offers/new" element={<RideOfferCreatePage />} />
                <Route path="/places/new" element={<LegacyAddPlaceRoute />} />
                <Route path="/places/mine" element={<MyPlacesRoute />} />
                <Route path="/hooma/new" element={<CreateHoomaPage />} />
                <Route path="/athletes/new" element={<CreateAthletesPage />} />
                <Route path="/athletes/venues/new" element={<VenueListingPage />} />
                <Route
                  path="/athletes/venues/places/new"
                  element={<VenuePlaceRegistrationPage />}
                />
                <Route
                  path="/athletes/venues/places/:placeId/edit"
                  element={<VenuePlaceEditPage />}
                />
                <Route
                  path="/athletes/venues/manage/:listingId/edit"
                  element={<VenueListingPage />}
                />
                <Route path="/athletes/venues/:listingId/book" element={<VenueBookingPage />} />
                <Route
                  path="/athletes/venues/mine"
                  element={<VenueOwnerPage Whistle={BookingWhistleSheet} />}
                />
              </Route>
              <Route path="/pitch/manage" element={<PitchManagePage />} />
              <Route path="/pitch/edit" element={<PitchListingEditRoute />} />
              <Route path="/pitch/:placeId" element={<PitchDetailRoute />} />
              <Route path="/requests/new" element={<RequestCreatePage />} />
              <Route path="/requests" element={<RequestsPage tab="requests" />} />
              <Route path="/requests/fundme" element={<FundraisingPage />} />
              <Route path="/requests/fundme/:fundraiserId" element={<FundraiserDetailPage />} />
              <Route path="/requests/donations" element={<DonationsPage />} />
              <Route path="/requests/donations/:donationId" element={<DonationDetailRoute />} />
              <Route path="/requests/:requestId" element={<RequestDetailRoute />} />
              <Route path="/fundme" element={<Navigate to="/requests/fundme" replace />} />
              <Route path="/rides" element={<RidesPage />} />
              <Route path="/rides/where" element={<RideWherePage />} />
              <Route path="/rides/matchday" element={<MatchdayRideRoute />} />
              <Route path="/rides/anywhere" element={<AnywhereRideRoute />} />
              <Route path="/rides/requests" element={<RideRequestsPage />} />
              <Route path="/rides/requests/:requestId" element={<RideRequestDetailRoute />} />
              <Route path="/rides/requests/:requestId/edit" element={<RideRequestEditRoute />} />
              <Route path="/rides/offers" element={<RideOffersPage />} />
              <Route path="/rides/offers/:offerId/edit" element={<RideOfferEditRoute />} />
              <Route path="/rides/offers/:offerId" element={<RideOfferDetailRoute />} />
              <Route path="/rides/mine" element={<RideMinePage />} />
              <Route path="/places" element={<PlacesPage />} />
              <Route path="/places/:placeId/edit" element={<PlaceEditRoute />} />
              <Route path="/places/:placeId" element={<PlaceDetailRoute />} />
              <Route path="/events/new" element={<CreateEventRoute />} />
              <Route path="/events/:eventId/edit" element={<EventEditRoute />} />
              <Route path="/events/shared/:token" element={<EventSharedGameRoute />} />
              <Route path="/events/:eventId/referee" element={<PlayRefereeRoute />} />
              <Route
                path="/referee-invite"
                element={
                  <RefereeInvitePage
                    accountCard={
                      // Telegram creates accounts from the Telegram identity, so it keeps the link.
                      runtime.initData
                        ? undefined
                        : (handle, done) => <InviteAccountCard handle={handle} onDone={done} />
                    }
                  />
                }
              />
              <Route path="/events/:eventId" element={<EventDetailRoute />} />
              <Route path="/events/:eventId/formation" element={<EventFormationRoute />} />
              <Route path="/events/:eventId/chat" element={<EventChatRoute />} />
              <Route path="/events/:eventId/check-in" element={<EventCheckInRoute />} />
              <Route path="/hooma" element={<HoomaPage />} />
              <Route path="/hooma/:communityId/edit" element={<HoomaEditRoute />} />
              <Route path="/hooma/:communityId" element={<HoomaDetailRoute />} />
              <Route path="/athletes" element={<AthletesHubRoute />} />
              <Route path="/athletes/venues" element={<VenuesDirectoryPage />} />
              <Route path="/athletes/venues/:listingId" element={<VenueDetailPage />} />
              <Route path="/athletes/gear-up" element={<GearUpPage />} />
              <Route path="/athletes/gear-up/add-store" element={<AddGearUpShopPage />} />
              <Route
                path="/athletes/gear-up/products/:productId"
                element={<GearUpProductDetailRoute />}
              />
              <Route path="/athletes/gear-up/shops/:placeId" element={<GearUpShopDetailRoute />} />
              <Route
                path="/athletes/gear-up/shops/:placeId/manage"
                element={<GearUpProductManageRoute />}
              />
              <Route path="/athletes/:athletesCommunityId" element={<AthletesDetailRoute />} />
              <Route path="/teams" element={<TeamsPage />} />
              <Route path="/teams/new" element={<CreateTeamPage />} />
              <Route path="/teams/control" element={<TeamsControlRoute />} />
              <Route path="/teams/games/:gameId" element={<TeamGameRoute />} />
              <Route path="/teams/games/:gameId/referee" element={<TeamGameRefereeRoute />} />
              <Route path="/teams/challenges/:challengeId" element={<TeamChallengeRoute />} />
              <Route path="/teams/:teamId/edit" element={<TeamEditRoute />} />
              <Route path="/teams/:teamId/lineup" element={<TeamLineupRoute />} />
              <Route path="/teams/:teamId" element={<TeamDetailRoute />} />
              <Route path="/tournaments" element={<TournamentsPage />} />
              <Route path="/tournaments/:tournamentId" element={<TournamentDetailRoute />} />
              <Route
                path="/tournaments/:tournamentId/bracket"
                element={<TournamentFullBracketRoute />}
              />
              <Route
                path="/tournaments/:tournamentId/entries/:entryId/coaching"
                element={<TournamentCoachingBoardRoute />}
              />
              <Route
                path="/tournaments/:tournamentId/matches/:matchId"
                element={<TournamentFixtureRoute />}
              />
              <Route path="/arena/*" element={<ArenaRoute />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </HoomaShell>
      </AccountProvider>
    </HoomaFrontendProvider>
  );
}

export function HoomaRouter() {
  return (
    <BrowserRouter>
      <HoomaRoutes />
    </BrowserRouter>
  );
}
