import { Suspense, useEffect, type ReactNode } from "react";
import { Link, Outlet, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { lazyWithReload } from "@hooma/ui/lazy";
import { useHoomaFrontend } from "../context";
import { successNavigationState } from "../interaction-feedback";
import { PageBanner } from "../page-banner/PageBanner";
import { keepArena } from "../offline/keep-arena";
import { DumbbellIcon, GladiatorsIcon, SwordsIcon, TrophyIcon } from "../ui/HoomaIcons";
import { arenaPath } from "./arena-path";
import { ArenaThemeButton, type ArenaAppearance } from "./ArenaThemeButton";
import type { ArenaVisit, WhistleWindow } from "./use-athlete-actions";
import "./arena-page.css";

const GladiatorsSection = lazyWithReload(() =>
  import("./gladiators/GladiatorsSection").then((module) => ({
    default: module.GladiatorsSection,
  })),
);
const BattlesFrame = lazyWithReload(() =>
  import("./BattlesFrame").then((module) => ({ default: module.BattlesFrame })),
);
const FightCard = lazyWithReload(() =>
  import("./challenges/FightCard").then((module) => ({ default: module.FightCard })),
);
const MyChallenges = lazyWithReload(() =>
  import("./challenges/MyChallenges").then((module) => ({ default: module.MyChallenges })),
);
const PublicChallenges = lazyWithReload(() =>
  import("./challenges/PublicChallenges").then((module) => ({ default: module.PublicChallenges })),
);
const CatalogueSection = lazyWithReload(() =>
  import("./catalogue/CatalogueSection").then((module) => ({ default: module.CatalogueSection })),
);
const ChallengeTypeRoute = lazyWithReload(() =>
  import("./catalogue/ChallengeTypePage").then((module) => ({
    default: module.ChallengeTypeRoute,
  })),
);
const RanksSection = lazyWithReload(() =>
  import("./ranks/RanksSection").then((module) => ({ default: module.RanksSection })),
);
const TrainingSection = lazyWithReload(() =>
  import("../training/TrainingSection").then((module) => ({ default: module.TrainingSection })),
);
const LiveSection = lazyWithReload(() =>
  import("./live/LiveSection").then((module) => ({ default: module.LiveSection })),
);
const AthletePassportPage = lazyWithReload(() =>
  import("./passport/AthletePassportPage").then((module) => ({
    default: module.AthletePassportPage,
  })),
);

const tabs = [
  { label: "Gladiators", Icon: GladiatorsIcon, to: arenaPath.gladiators(), also: [] },
  {
    label: "Battles",
    Icon: SwordsIcon,
    to: arenaPath.challenges(),
    also: [arenaPath.catalogue(), arenaPath.live()],
  },
  { label: "Ranks", Icon: TrophyIcon, to: arenaPath.ranks(), also: [] },
  { label: "Train", Icon: DumbbellIcon, to: arenaPath.training(), also: [] },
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
  appearance,
  notFound,
}: Account & {
  /** The app's own Whistle conversation with one person. */
  readonly Whistle?: WhistleWindow;
  /** The app's themes, offered from the banner. */
  readonly appearance?: ArenaAppearance | undefined;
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
  };
  const account = { me, accountLoading, accountError };
  const mine = <MyChallenges signedIn={me !== null} />;
  const live = <LiveSection {...visit} />;

  return (
    <Routes>
      <Route element={<ArenaFrame appearance={appearance} />}>
        <Route
          path="training"
          element={
            <div className="arena-canvas">
              <TrainingSection
                userId={me?.id ?? null}
                offlineOwnerId={offlineOwnerId}
                signInHref={accountLoading ? null : authenticationHref(arenaPath.training())}
                accountError={accountError}
              />
            </div>
          }
        />
        <Route element={<WithAccount {...account} />}>
          <Route index element={<GladiatorsSection key={me?.id ?? "guest"} {...visit} />} />
          <Route path="ranks" element={<RanksSection {...visit} />} />
          <Route element={<BattlesFrame userId={me?.id ?? null} />}>
            <Route path="challenges" element={<FightCard />} />
            <Route path="challenges/mine" element={mine} />
            <Route
              path="challenges/results"
              element={
                <PublicChallenges
                  {...visit}
                  title="Results"
                  state="COMPLETED"
                  address={arenaPath.results()}
                  empty="No public result yet. The first one shows here."
                />
              }
            />
            <Route path="challenges/:challengeId" element={mine} />
            <Route path="live" element={live} />
            <Route path="live/:challengeId" element={live} />
            <Route path="catalogue" element={<CatalogueSection />} />
          </Route>
          <Route path="catalogue/:challenge" element={<ChallengeTypeRoute {...visit} />} />
        </Route>
      </Route>
      <Route element={<BareLane {...account} />}>
        <Route path="athletes/:username" element={<PassportRoute {...visit} />} />
      </Route>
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

const loading = (
  <p className="arena-canvas" role="status">
    Loading…
  </p>
);

/** The banner and the tabs, which stay while the part below changes. */
function ArenaFrame({ appearance }: { readonly appearance: ArenaAppearance | undefined }) {
  const { pathname } = useLocation();
  const under = (address: string) => pathname === address || pathname.startsWith(`${address}/`);
  return (
    <div className="arena-page">
      <div className="arena-top">
        <PageBanner placementId="ARENA_TOP" className="page-banner--arena" />
        {appearance ? (
          <div className="arena-top__corner hooma-lane--media">
            <ArenaThemeButton {...appearance} />
          </div>
        ) : null}
      </div>
      <div className="hooma-lane--nav">
        <h1 className="arena-page__title">HOOMA Arena</h1>
        <nav className="arena-tabs" aria-label="Arena sections">
          {tabs.map(({ label, Icon, to, also }) => {
            const open = to === arenaPath.gladiators() ? pathname === to : under(to);
            const here = open || also.some(under);
            return (
              <Link key={to} to={to} aria-current={here ? "page" : undefined}>
                <Icon size={22} />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="hooma-lane--content">
        <Suspense fallback={loading}>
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
function BareLane(account: Account) {
  return (
    <>
      <div className="hooma-lane--content">
        <AccountStatus {...account} />
      </div>
      {account.accountLoading ? null : (
        <Suspense fallback={<div className="hooma-lane--content">{loading}</div>}>
          <div className="hooma-lane--bleed">
            <Outlet />
          </div>
        </Suspense>
      )}
    </>
  );
}

function AccountStatus({ me, accountLoading, accountError }: Account) {
  if (accountLoading)
    return (
      <p className="arena-canvas" role="status">
        Checking your HOOMA account…
      </p>
    );
  return accountError && !me ? (
    <p className="arena-canvas" role="alert">
      Unable to load your HOOMA account.
    </p>
  ) : null;
}
