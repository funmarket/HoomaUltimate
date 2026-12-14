import { DRIVER_REGISTRATION_PATH } from "../../profile/driver-registration-path";
import { MyWhistleBoardPage } from "../../whistle/MyWhistleBoardPage";
import { Suspense, useMemo } from "react";
import { lazyWithReload } from "@hooma/ui";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  AddGearUpShopPage,
  AddPlacePage,
  AthletesDetailPage,
  AthletesPage,
  CreateAthletesPage,
  CheckInPage,
  CoachControlRoomPage,
  CreateEventPage,
  CreateHoomaPage,
  CreateTeamPage,
  EditEventPage,
  EventChatPage,
  EventDetailPage,
  EventSharedGamePage,
  FundraiserDetailPage,
  FundraisingPage,
  FormationBuilderPage,
  GamerGamePage,
  GamersPage,
  GearUpPage,
  GearUpProductDetailPage,
  GearUpProductManagePage,
  GearUpShopDetailPage,
  HoomaDetailPage,
  HoomaEditPage,
  HoomaFrontendProvider,
  HoomaPage,
  PitchDetailPage,
  PitchListingEditPage,
  PitchBookingDetailPage,
  PitchSharedBookingPage,
  PitchMyBookingsPage,
  PitchAddPage,
  PitchManagePage,
  PitchPage,
  PlaceDetailPage,
  PlaceEditPage,
  PlacesPage,
  RequestCreatePage,
  RequestDetailPage,
  DonationsPage,
  DonationDetailPage,
  RequestsPage,
  RideMinePage,
  RideOfferCreatePage,
  RideOfferDetailPage,
  RideOffersPage,
  RideRequestCreatePage,
  RideRequestDetailPage,
  RideRequestsPage,
  RidesPage,
  TeamDetailPage,
  TeamChallengePage,
  TeamEditPage,
  TeamGamePage,
  TeamLineupPage,
  TeamsPage,
  TournamentDetailPage,
  TournamentFullBracketPage,
  TournamentCoachingBoardPage,
  TournamentsPage,
  useHoomaFrontend,
  WatchPage,
} from "@hooma/frontend";
import { AccountProvider, useAccount } from "../../account/AccountProvider";
import { PlayRoute } from "../../pages/PlayRoute";
import { HomePage } from "../../home/HomePage";
import { createTelegramRuntime } from "../../telegram/runtime";
import { HoomaShell } from "../shell/HoomaShell";

const TeamGameRefereePage = lazyWithReload(() =>
  import("@hooma/frontend/team-game-referee").then((module) => ({
    default: module.TeamGameRefereePage,
  })),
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
  import("../../admin/AdminApp").then((module) => ({ default: module.AdminApp })),
);
const ProfilePage = lazyWithReload(() =>
  import("../../profile/ProfilePage").then((module) => ({ default: module.ProfilePage })),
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
  import("../../settings/SettingsPage").then((module) => ({ default: module.SettingsPage })),
);
const NotFoundPage = lazyWithReload(() =>
  import("../../pages/NotFoundPage").then((module) => ({ default: module.NotFoundPage })),
);

function requiredParam(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing route parameter ${name}`);
  return value;
}

function PublicProfileRoute() {
  const { username } = useParams();
  return <PublicProfilePage username={requiredParam("username", username)} />;
}

function GamersRoute() {
  const { me, loading, error } = useAccount();
  return <GamersPage me={me} accountLoading={loading} accountError={error} />;
}

function AthletesHubRoute() {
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

  return (
    <AthletesPage
      onCreateCommunity={createCommunity}
      createCommunityDisabled={loading || Boolean(error && !me)}
    />
  );
}

function CreateAthletesRoute() {
  const { authenticationHref } = useHoomaFrontend();
  const { me, loading, error } = useAccount();

  if (loading) return <p className="status">Loading account…</p>;
  if (me) return <CreateAthletesPage />;
  if (error) return <p className="status">{error}</p>;

  const href = authenticationHref("/athletes/new");
  return href ? <Navigate to={href} replace /> : <p className="status">Authentication required.</p>;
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
  return <TeamChallengePage challengeId={requiredParam("challengeId", challengeId)} />;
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
  return <EventChatPage eventId={requiredParam("eventId", eventId)} />;
}

function EventCheckInRoute() {
  const { eventId } = useParams();
  return <CheckInPage eventId={requiredParam("eventId", eventId)} />;
}

function GamerGameRoute() {
  const { gameSlug } = useParams();
  return <GamerGamePage gameSlug={requiredParam("gameSlug", gameSlug)} />;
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
              <Route path="/pitch/new" element={<PitchAddPage />} />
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
              <Route path="/rides/matchday" element={<MatchdayRideRoute />} />
              <Route path="/rides/anywhere" element={<AnywhereRideRoute />} />
              <Route path="/rides/request" element={<RideRequestCreatePage />} />
              <Route path="/rides/requests" element={<RideRequestsPage />} />
              <Route path="/rides/requests/:requestId" element={<RideRequestDetailRoute />} />
              <Route path="/rides/requests/:requestId/edit" element={<RideRequestEditRoute />} />
              <Route path="/rides/offers" element={<RideOffersPage />} />
              <Route path="/rides/offers/new" element={<RideOfferCreatePage />} />
              <Route path="/rides/offers/:offerId/edit" element={<RideOfferEditRoute />} />
              <Route path="/rides/offers/:offerId" element={<RideOfferDetailRoute />} />
              <Route path="/rides/mine" element={<RideMinePage />} />
              <Route path="/places" element={<PlacesPage />} />
              <Route path="/places/new" element={<LegacyAddPlaceRoute />} />
              <Route path="/places/:placeId/edit" element={<PlaceEditRoute />} />
              <Route path="/places/:placeId" element={<PlaceDetailRoute />} />
              <Route path="/events/new" element={<CreateEventPage />} />
              <Route path="/events/:eventId/edit" element={<EventEditRoute />} />
              <Route path="/events/shared/:token" element={<EventSharedGameRoute />} />
              <Route path="/events/:eventId" element={<EventDetailRoute />} />
              <Route path="/events/:eventId/formation" element={<EventFormationRoute />} />
              <Route path="/events/:eventId/chat" element={<EventChatRoute />} />
              <Route path="/events/:eventId/check-in" element={<EventCheckInRoute />} />
              <Route path="/hooma" element={<HoomaPage />} />
              <Route path="/hooma/new" element={<CreateHoomaPage />} />
              <Route path="/hooma/:communityId/edit" element={<HoomaEditRoute />} />
              <Route path="/hooma/:communityId" element={<HoomaDetailRoute />} />
              <Route path="/athletes" element={<AthletesHubRoute />} />
              <Route path="/athletes/new" element={<CreateAthletesRoute />} />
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
              <Route path="/teams/control" element={<CoachControlRoomPage />} />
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
              <Route path="/gamers" element={<GamersRoute />} />
              <Route path="/gamers/games/:gameSlug" element={<GamerGameRoute />} />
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
