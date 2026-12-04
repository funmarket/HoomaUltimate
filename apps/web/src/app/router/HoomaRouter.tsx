import { lazy, Suspense, useMemo } from "react";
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
  FundraiserDetailPage,
  FundraisingPage,
  FormationBuilderPage,
  GamerGamePage,
  GamersPage,
  GearUpPage,
  GearUpProductDetailPage,
  GearUpShopDetailPage,
  HoomaDetailPage,
  HoomaEditPage,
  HoomaFrontendProvider,
  HoomaPage,
  PitchDetailPage,
  PitchListingEditPage,
  PitchBookingDetailPage,
  PitchMyBookingsPage,
  PitchAddPage,
  PitchManagePage,
  PitchPage,
  PlaceDetailPage,
  PlaceEditPage,
  PlacesPage,
  PlayPage,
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
  RideProductPage,
  RideProductBrowsePage,
  RideProductDetailPage,
  RideProductEditPage,
  resolveRideProductRoute,
  legacyRideHubDestination,
  TeamDetailPage,
  TeamEditPage,
  TeamLineupPage,
  TeamsPage,
  useHoomaFrontend,
  WatchPage,
} from "@hooma/frontend";
import { AccountProvider, useAccount } from "../../account/AccountProvider";
import { HomePage } from "../../home/HomePage";
import { RideFormAppearance } from "../../settings/RideFormAppearance";
import { createTelegramRuntime } from "../../telegram/runtime";
import { HoomaShell } from "../shell/HoomaShell";

const AuthApp = lazy(() =>
  import("../../auth/AuthApp").then((module) => ({ default: module.AuthApp })),
);
const TelegramAccountActivationPage = lazy(() =>
  import("../../auth/TelegramAccountActivationPage").then((module) => ({
    default: module.TelegramAccountActivationPage,
  })),
);
const AdminApp = lazy(() =>
  import("../../admin/AdminApp").then((module) => ({ default: module.AdminApp })),
);
const ProfilePage = lazy(() =>
  import("../../profile/ProfilePage").then((module) => ({ default: module.ProfilePage })),
);
const PublicProfilePage = lazy(() =>
  import("../../profile/PublicProfilePage").then((module) => ({
    default: module.PublicProfilePage,
  })),
);
const SettingsPage = lazy(() =>
  import("../../settings/SettingsPage").then((module) => ({ default: module.SettingsPage })),
);
const NotFoundPage = lazy(() =>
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

function TeamEditRoute() {
  const { teamId } = useParams();
  return <TeamEditPage teamId={requiredParam("teamId", teamId)} />;
}

function TeamLineupRoute() {
  const { teamId } = useParams();
  return <TeamLineupPage teamId={requiredParam("teamId", teamId)} />;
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
  return <PlaceEditPage placeId={requiredParam("placeId", placeId)} />;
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

function PitchBookingDetailRoute() {
  const { bookingId } = useParams();
  return <PitchBookingDetailPage bookingId={requiredParam("bookingId", bookingId)} />;
}

function EventDetailRoute() {
  const { eventId } = useParams();
  return <EventDetailPage eventId={requiredParam("eventId", eventId)} />;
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
  const { search } = useLocation();
  const id = requiredParam("offerId", offerId);
  return new URLSearchParams(search).get("version") === "v2" ? (
    <RideProductDetailPage side="offers" id={id} />
  ) : (
    <RideOfferDetailPage offerId={id} />
  );
}

function RideOfferEditRoute() {
  const { offerId } = useParams();
  const id = requiredParam("offerId", offerId);
  const { search } = useLocation();
  if (new URLSearchParams(search).get("version") === "v2") {
    return (
      <AuthenticatedRideForm>
        {(account) => <RideProductEditPage key={`${account}:offer:${id}`} actor="OFFER" id={id} />}
      </AuthenticatedRideForm>
    );
  }
  return <RideOfferCreatePage offerId={id} />;
}

function RideRequestEditRoute() {
  const { requestId } = useParams();
  const id = requiredParam("requestId", requestId);
  const { search } = useLocation();
  if (new URLSearchParams(search).get("version") === "v2") {
    return (
      <AuthenticatedRideForm>
        {(account) => (
          <RideProductEditPage key={`${account}:request:${id}`} actor="REQUEST" id={id} />
        )}
      </AuthenticatedRideForm>
    );
  }
  return <RideRequestCreatePage requestId={id} />;
}

function RideRequestDetailRoute() {
  const { requestId } = useParams();
  const { search } = useLocation();
  const id = requiredParam("requestId", requestId);
  return new URLSearchParams(search).get("version") === "v2" ? (
    <RideProductDetailPage side="requests" id={id} />
  ) : (
    <RideRequestDetailPage requestId={id} />
  );
}

function RideHubRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  const redirect = legacyRideHubDestination(location.pathname, location.search);
  const query = new URLSearchParams(location.search);
  const initialSide = query.get("activity") === "requests" ? "requests" : "offers";
  const retired = query.get("retired");
  if (redirect) return <Navigate to={redirect} replace />;
  return (
    <RidesPage
      initialSide={initialSide}
      retired={retired === "anywhere" || retired === "ambiguous" ? retired : undefined}
      onSideChange={(side) => {
        query.set("activity", side);
        navigate({ search: query.toString() }, { replace: true, preventScrollReset: true });
      }}
    />
  );
}

function AuthenticatedRideForm({ children }: { children: (account: string) => React.ReactNode }) {
  const location = useLocation();
  const { authenticationHref } = useHoomaFrontend();
  const { me, loading, error } = useAccount();
  if (loading)
    return (
      <p role="status" className="status">
        Loading account…
      </p>
    );
  if (me)
    return (
      <>
        <RideFormAppearance key={me.id} />
        {children(me.id)}
      </>
    );
  if (error)
    return (
      <p role="alert" className="status">
        {error}
      </p>
    );
  const href = authenticationHref(location.pathname + location.search);
  return href ? <Navigate to={href} replace /> : <p className="status">Authentication required.</p>;
}

function RideProductRoute() {
  const { product } = useParams();
  const { search } = useLocation();
  const actors = new URLSearchParams(search).getAll("actor");
  const actor = actors.length > 1 ? "invalid" : (actors[0] ?? null);
  if (resolveRideProductRoute(product, actor).kind === "actor") {
    return (
      <AuthenticatedRideForm>
        {(account) => <RideProductPage key={account} product={product} actor={actor} />}
      </AuthenticatedRideForm>
    );
  }
  return <RideProductPage product={product} actor={actor} />;
}

function RideDiscoveryRoute({ side }: { side: "offers" | "requests" }) {
  const { search } = useLocation();
  const query = new URLSearchParams(search);
  const products = query.getAll("product");
  if (query.get("view") === "activity" || products.length > 0) {
    return (
      <RideProductBrowsePage
        side={side}
        product={products.length > 1 ? "" : (products[0] ?? null)}
      />
    );
  }
  return side === "offers" ? <RideOffersPage /> : <RideRequestsPage />;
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
              <Route path="/profile/:username" element={<PublicProfileRoute />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/admin/*" element={<AdminApp />} />
              <Route path="/play" element={<PlayPage />} />
              <Route path="/watch" element={<WatchPage />} />
              <Route path="/gear-up" element={<Navigate to="/athletes/gear-up" replace />} />
              <Route path="/gear-up/products/:productId" element={<LegacyGearUpProductRoute />} />
              <Route path="/gear-up/shops/:placeId" element={<LegacyGearUpShopRoute />} />
              <Route path="/pitch" element={<PitchPage />} />
              <Route path="/pitch/bookings" element={<PitchMyBookingsPage />} />
              <Route path="/pitch/bookings/:bookingId" element={<PitchBookingDetailRoute />} />
              <Route path="/pitch/new" element={<PitchAddPage />} />
              <Route path="/pitch/manage" element={<PitchManagePage />} />
              <Route path="/pitch/edit" element={<PitchListingEditPage />} />
              <Route path="/pitch/:placeId" element={<PitchDetailRoute />} />
              <Route path="/requests/new" element={<RequestCreatePage />} />
              <Route path="/requests" element={<RequestsPage tab="requests" />} />
              <Route path="/requests/fundme" element={<FundraisingPage />} />
              <Route path="/requests/fundme/:fundraiserId" element={<FundraiserDetailPage />} />
              <Route path="/requests/donations" element={<DonationsPage />} />
              <Route path="/requests/donations/:donationId" element={<DonationDetailRoute />} />
              <Route path="/requests/:requestId" element={<RequestDetailRoute />} />
              <Route path="/fundme" element={<Navigate to="/requests/fundme" replace />} />
              <Route path="/rides" element={<RideHubRoute />} />
              <Route path="/rides/product/:product" element={<RideProductRoute />} />
              <Route path="/rides/matchday" element={<RideHubRoute />} />
              <Route path="/rides/anywhere" element={<RideHubRoute />} />
              <Route path="/rides/request" element={<RideRequestCreatePage />} />
              <Route path="/rides/requests" element={<RideDiscoveryRoute side="requests" />} />
              <Route path="/rides/requests/:requestId" element={<RideRequestDetailRoute />} />
              <Route path="/rides/requests/:requestId/edit" element={<RideRequestEditRoute />} />
              <Route path="/rides/offers" element={<RideDiscoveryRoute side="offers" />} />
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
              <Route path="/athletes/:athletesCommunityId" element={<AthletesDetailRoute />} />
              <Route path="/teams" element={<TeamsPage />} />
              <Route path="/teams/new" element={<CreateTeamPage />} />
              <Route path="/teams/control" element={<CoachControlRoomPage />} />
              <Route path="/teams/:teamId/edit" element={<TeamEditRoute />} />
              <Route path="/teams/:teamId/lineup" element={<TeamLineupRoute />} />
              <Route path="/teams/:teamId" element={<TeamDetailRoute />} />
              <Route path="/gamers" element={<GamersPage />} />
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
