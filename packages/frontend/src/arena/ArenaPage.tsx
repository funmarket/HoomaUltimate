import { useHoomaTranslation } from "@hooma/ui/i18n";
import { Suspense, useEffect, type ReactNode } from "react";
import { Link, Outlet, Route, Routes, useLocation, useParams } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import { lazyWithReload } from "@hooma/ui/lazy";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { keepArena } from "../offline/keep-arena";
import { DumbbellIcon, GladiatorsIcon, SwordsIcon, TrophyIcon } from "../ui/HoomaIcons";
import { arenaPath } from "./arena-path";
import type { PlayerCardWindow, WhistleWindow } from "./arena-context";
import "./arena-page.css";

// Acting on a person loads with the page's parts, so Arena's own frame stays small.
const ArenaActions = lazyWithReload(() =>
  import("./ArenaActions").then((module) => ({ default: module.ArenaActions })),
);
const GladiatorsSection = lazyWithReload(() =>
  import("./gladiators/GladiatorsSection").then((module) => ({
    default: module.GladiatorsSection,
  })),
);
const TeamFixtures = lazyWithReload(() =>
  import("./TeamFixtures").then((module) => ({ default: module.TeamFixtures })),
);
const BattlesFrame = lazyWithReload(() =>
  import("./BattlesFrame").then((module) => ({ default: module.BattlesFrame })),
);
// Asked once ever, so only the first visit needs it.
const ArenaAgeGate = lazyWithReload(() =>
  import("./ArenaAgeGate").then((module) => ({ default: module.ArenaAgeGate })),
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
const OpenChallengePage = lazyWithReload(() =>
  import("./open/OpenChallengePage").then((module) => ({ default: module.OpenChallengePage })),
);
const CatalogueSection = lazyWithReload(() =>
  import("./catalogue/CatalogueSection").then((module) => ({ default: module.CatalogueSection })),
);
const ChallengeTypeRoute = lazyWithReload(() =>
  import("./catalogue/ChallengeTypePage").then((module) => ({
    default: module.ChallengeTypeRoute,
  })),
);
const LeaderboardPage = lazyWithReload(() =>
  import("./ranks/LeaderboardPage").then((module) => ({ default: module.LeaderboardPage })),
);
const TrainingSection = lazyWithReload(() =>
  import("../training/TrainingSection").then((module) => ({ default: module.TrainingSection })),
);
const LiveSection = lazyWithReload(() =>
  import("./live/LiveSection").then((module) => ({ default: module.LiveSection })),
);
const SoloLiveSheet = lazyWithReload(() =>
  import("./solo/SoloLiveSheet").then((module) => ({ default: module.SoloLiveSheet })),
);
const TrainLive = lazyWithReload(() =>
  import("./solo/TrainLive").then((module) => ({ default: module.TrainLive })),
);
const AthletePassportPage = lazyWithReload(() =>
  import("./passport/AthletePassportPage").then((module) => ({
    default: module.AthletePassportPage,
  })),
);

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
  PlayerCard,
  notFound,
}: Account & {
  /** The app's own Whistle conversation with one person. */
  readonly Whistle?: WhistleWindow;
  readonly PlayerCard?: PlayerCardWindow;
  readonly notFound: ReactNode;
}) {
  const { authenticationHref } = useHoomaFrontend();
  useEffect(keepArena, []);
  const account = { me, accountLoading, accountError };
  const mine = <MyChallenges signedIn={me !== null} />;
  const live = <LiveSection me={me} />;

  return (
    <Routes>
      <Route element={<ArenaFrame me={me} Whistle={Whistle} />}>
        <Route
          path="training"
          element={
            <div>
              <TrainingSection
                userId={me?.id ?? null}
                offlineOwnerId={offlineOwnerId}
                signInHref={accountLoading ? null : authenticationHref(arenaPath.training())}
                accountError={accountError}
              />
              {accountLoading ? null : <TrainLive />}
            </div>
          }
        />
        <Route element={<WithAccount {...account} />}>
          <Route index element={<LeaderboardPage PlayerCard={PlayerCard} />} />
          <Route
            path="gladiators"
            element={<GladiatorsSection key={me?.id ?? "guest"} me={me} />}
          />
          <Route path="ranks" element={<LeaderboardPage PlayerCard={PlayerCard} />} />
          <Route element={<BattlesFrame userId={me?.id ?? null} />}>
            <Route path="challenges" element={<FightCard />} />
            <Route path="challenges/teams" element={<TeamFixtures />} />
            <Route path="challenges/mine" element={mine} />
            <Route
              path="open/:openId"
              element={
                <>
                  <FightCard />
                  <OpenChallengePage />
                </>
              }
            />
            <Route
              path="challenges/results"
              element={
                <PublicChallenges
                  me={me}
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
            <Route path="live/battles" element={live} />
            <Route path="live/training" element={live} />
            <Route
              path="live/training/:liveId"
              element={
                <>
                  {live}
                  <SoloLiveSheet />
                </>
              }
            />
            <Route path="catalogue" element={<CatalogueSection />} />
          </Route>
          <Route path="catalogue/:challenge" element={<ChallengeTypeRoute me={me} />} />
        </Route>
      </Route>
      <Route element={<BareLane {...account} Whistle={Whistle} />}>
        <Route path="athletes/:username" element={<PassportRoute me={me} />} />
      </Route>
      <Route path="*" element={notFound} />
    </Routes>
  );
}

function PassportRoute({ me }: { readonly me: MeResponse | null }) {
  const { username = "" } = useParams();
  return (
    <AthletePassportPage key={`${me?.id ?? "guest"}|${username}`} username={username} me={me} />
  );
}

const loading = (
  <p className="arena-canvas" role="status">
    Loading…
  </p>
);

/** The banner and the tabs, which stay while the part below changes. */
function ArenaFrame({
  me,
  Whistle,
}: {
  readonly me: MeResponse | null;
  readonly Whistle: WhistleWindow | undefined;
}) {
  const { pathname } = useLocation();
  const { t } = useHoomaTranslation("common");
  const tabs = [
    {
      label: t("arenaLabels.leaderboard"),
      Icon: TrophyIcon,
      to: arenaPath.ranks(),
      also: ["/arena"],
    },
    {
      label: t("arenaLabels.challenges"),
      Icon: SwordsIcon,
      to: arenaPath.challenges(),
      also: [arenaPath.catalogue(), arenaPath.live()],
    },
    {
      label: t("arenaLeaderboard.gladiators"),
      Icon: GladiatorsIcon,
      to: arenaPath.gladiators(),
      also: [],
    },
    { label: t("arenaLeaderboard.train"), Icon: DumbbellIcon, to: arenaPath.training(), also: [] },
  ];
  const leaderboard = pathname === "/arena" || pathname === arenaPath.ranks();
  const section =
    leaderboard ||
    [
      arenaPath.challenges(),
      arenaPath.teamFixtures(),
      arenaPath.live(),
      arenaPath.gladiators(),
      arenaPath.training(),
      arenaPath.mine(),
      arenaPath.results(),
      arenaPath.catalogue(),
      arenaPath.liveBattles(),
      arenaPath.liveTraining(),
    ].includes(pathname);
  const under = (address: string) => pathname === address || pathname.startsWith(`${address}/`);
  return (
    <div
      className="arena-page"
      data-arena-view={leaderboard ? "leaderboard" : undefined}
      data-arena-section={section ? "true" : undefined}
    >
      <div className="arena-top">
        <PageBanner placementId="ARENA_TOP" className="page-banner--arena" />
      </div>
      <div className="hooma-lane--nav">
        <h1 className="arena-page__title">HOOMA Arena</h1>
        <nav className="arena-tabs" aria-label="Arena sections">
          {tabs.map(({ label, Icon, to, also }) => {
            const open = to === arenaPath.gladiators() ? pathname === to : under(to);
            const here =
              open ||
              also.some((address) =>
                address === "/arena" ? pathname === address : under(address),
              );
            return (
              <Link
                key={to}
                to={to}
                state={{ preserveArenaScroll: true }}
                aria-current={here ? "page" : undefined}
              >
                <Icon size={22} />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="hooma-lane--content">
        <Suspense fallback={null}>
          <ArenaAgeGate />
        </Suspense>
        <Suspense fallback={loading}>
          <ArenaActions me={me} Whistle={Whistle}>
            <Outlet />
          </ArenaActions>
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
function BareLane({
  Whistle,
  ...account
}: Account & { readonly Whistle: WhistleWindow | undefined }) {
  return (
    <>
      <div className="hooma-lane--content">
        <Suspense fallback={null}>
          <ArenaAgeGate />
        </Suspense>
        <AccountStatus {...account} />
      </div>
      {account.accountLoading ? null : (
        <Suspense fallback={<div className="hooma-lane--content">{loading}</div>}>
          <div className="hooma-lane--bleed">
            <ArenaActions me={account.me} Whistle={Whistle}>
              <Outlet />
            </ArenaActions>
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
