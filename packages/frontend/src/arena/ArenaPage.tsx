import { Suspense, useEffect, type ReactNode } from "react";
import { NavLink, Outlet, Route, Routes, useNavigate, useParams } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { lazyWithReload } from "@hooma/ui/lazy";
import { useHoomaFrontend } from "../context";
import { successNavigationState } from "../interaction-feedback";
import { PageBanner } from "../page-banner/PageBanner";
import { keepArena } from "../offline/keep-arena";
import { arenaPath } from "./arena-path";
import type { ArenaVisit, WhistleWindow } from "./use-athlete-actions";
import "./arena-page.css";

const GladiatorsSection = lazyWithReload(() =>
  import("./gladiators/GladiatorsSection").then((module) => ({
    default: module.GladiatorsSection,
  })),
);
const ChallengesSection = lazyWithReload(() =>
  import("./challenges/ChallengesSection").then((module) => ({
    default: module.ChallengesSection,
  })),
);
const CatalogueSection = lazyWithReload(() =>
  import("./catalogue/CatalogueSection").then((module) => ({ default: module.CatalogueSection })),
);
const ChallengeTypeRoute = lazyWithReload(() =>
  import("./catalogue/ChallengeTypePage").then((module) => ({
    default: module.ChallengeTypeRoute,
  })),
);
const TrainingSection = lazyWithReload(() =>
  import("../training/TrainingSection").then((module) => ({ default: module.TrainingSection })),
);
const LiveChallengePage = lazyWithReload(() =>
  import("./live/LiveChallengePage").then((module) => ({ default: module.LiveChallengePage })),
);
const AthletePassportPage = lazyWithReload(() =>
  import("./passport/AthletePassportPage").then((module) => ({
    default: module.AthletePassportPage,
  })),
);

const tabs = [
  { label: "Gladiators", to: arenaPath.gladiators() },
  { label: "Challenges", to: arenaPath.challenges() },
  { label: "Catalogue", to: arenaPath.catalogue() },
  { label: "Training", to: arenaPath.training() },
];

type Account = {
  readonly me: MeResponse | null;
  /** Who may train here while HOOMA cannot be reached. */
  readonly offlineOwnerId?: string | null;
  readonly accountLoading: boolean;
  readonly accountError: string;
};

/** Everything under /arena. Each address loads only its own part. */
export function ArenaPage({
  me,
  offlineOwnerId = null,
  accountLoading,
  accountError,
  Whistle,
  notFound,
}: Account & {
  /** The app's own Whistle conversation with one person. */
  readonly Whistle?: WhistleWindow;
  readonly notFound: ReactNode;
}) {
  const navigate = useNavigate();
  const { authenticationHref } = useHoomaFrontend();
  useEffect(keepArena, []);
  const show = (challenge: ArenaChallenge, notice: string) =>
    void navigate(arenaPath.challenges(challenge.id), { state: successNavigationState(notice) });
  const visit: ArenaVisit = {
    me,
    Whistle,
    onSent: (challenge) => show(challenge, `Challenge sent to @${challenge.challenged.username}.`),
    onOpen: (challenge) => show(challenge, "This challenge is still waiting."),
  };
  const account = { me, accountLoading, accountError };
  const challenges = <ChallengesSection key={me?.id ?? "guest"} {...visit} />;

  return (
    <Routes>
      <Route element={<ArenaFrame />}>
        <Route
          path="training"
          element={
            <TrainingSection
              userId={me?.id ?? null}
              offlineOwnerId={offlineOwnerId}
              signInHref={accountLoading ? null : authenticationHref(arenaPath.training())}
              accountError={accountError}
            />
          }
        />
        <Route element={<WithAccount {...account} />}>
          <Route index element={<GladiatorsSection key={me?.id ?? "guest"} {...visit} />} />
          <Route path="challenges" element={challenges} />
          <Route path="challenges/:challengeId" element={challenges} />
          <Route path="catalogue" element={<CatalogueSection />} />
          <Route path="catalogue/:challenge" element={<ChallengeTypeRoute {...visit} />} />
        </Route>
      </Route>
      <Route element={<PassportLane {...account} />}>
        <Route path="athletes/:username" element={<PassportRoute {...visit} />} />
      </Route>
      {/* The two videos fill the screen; anyone may watch, signed in or not. */}
      <Route
        path="live/:challengeId"
        element={
          accountLoading ? (
            <AccountStatus {...account} />
          ) : (
            <Suspense fallback={<p role="status">Loading…</p>}>
              <LiveChallengePage me={me} />
            </Suspense>
          )
        }
      />
      <Route path="*" element={notFound} />
    </Routes>
  );
}

function PassportRoute(visit: ArenaVisit) {
  const { username = "" } = useParams();
  return (
    <AthletePassportPage
      key={`${visit.me?.id ?? "guest"}|${username}`}
      username={username}
      {...visit}
    />
  );
}

/** The banner and the four tabs, which stay while the part below changes. */
function ArenaFrame() {
  return (
    <div className="page arena-page">
      <PageBanner placementId="ARENA_TOP" className="page-banner--arena" />
      <div className="hooma-lane--nav">
        <h1 className="arena-page__title">HOOMA Arena</h1>
        <nav className="arena-tabs" aria-label="Arena sections">
          {tabs.map(({ label, to }) => (
            <NavLink key={to} to={to} end={to === arenaPath.gladiators()}>
              {label}
            </NavLink>
          ))}
        </nav>
      </div>
      <div className="hooma-lane--content">
        <Suspense fallback={<p role="status">Loading…</p>}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  );
}

/** Waits until HOOMA knows who is looking, so nothing is shown twice. */
function WithAccount(account: Account) {
  return (
    <>
      <AccountStatus {...account} />
      {account.accountLoading ? null : <Outlet />}
    </>
  );
}

/** A Passport fills the screen, without the banner and the tabs. */
function PassportLane(account: Account) {
  const loading = (
    <div className="hooma-lane--content">
      <p role="status">Loading…</p>
    </div>
  );
  return (
    <>
      <div className="hooma-lane--content">
        <AccountStatus {...account} />
      </div>
      {account.accountLoading ? null : (
        <Suspense fallback={loading}>
          <div className="hooma-lane--bleed">
            <Outlet />
          </div>
        </Suspense>
      )}
    </>
  );
}

function AccountStatus({ me, accountLoading, accountError }: Account) {
  if (accountLoading) return <p role="status">Checking your HOOMA account…</p>;
  return accountError && !me ? <p role="alert">Unable to load your HOOMA account.</p> : null;
}
