import { useHoomaTranslation } from "@hooma/ui/i18n";
import { Suspense } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { arenaPath } from "./arena-path";
import { CHALLENGE_TYPES } from "./challenges/arena-challenge-text";
import { challengeRow } from "./challenges/challenge-stage";
import { useMyChallenges } from "./challenges/use-my-challenges";
import { useMyOpen } from "./open/use-my-open";

/** Challenges: the challenges and who is live. The member's own are read once for all its pages. */
export function BattlesFrame({ userId }: { readonly userId: string | null }) {
  const { pathname } = useLocation();
  const { t } = useHoomaTranslation("common");
  const mine = useMyChallenges(userId);
  const open = useMyOpen(userId);
  const live = pathname.startsWith(arenaPath.live());
  const teams = pathname === arenaPath.teamFixtures();
  const waiting =
    (mine.items?.filter((one) => challengeRow(one).mine).length ?? 0) +
    open.posted.filter((one) => one.takerCount).length;
  const inMine =
    pathname.startsWith(`${arenaPath.challenges()}/`) && pathname !== arenaPath.results();
  return (
    <div className="arena-battles">
      <nav className="arena-seg" aria-label={t("arenaLabels.challenges")}>
        <Link
          to={arenaPath.challenges()}
          state={{ preserveArenaScroll: true }}
          aria-current={live || teams ? undefined : "page"}
        >
          {t("arenaLabels.individual")}
        </Link>
        <NavLink to={arenaPath.teamFixtures()} state={{ preserveArenaScroll: true }}>
          {t("arenaLabels.teams")}
        </NavLink>
        <NavLink to={arenaPath.live()} state={{ preserveArenaScroll: true }}>
          {t("arenaLabels.live")}
        </NavLink>
      </nav>
      {live || teams ? null : (
        <nav className="arena-chips" aria-label={t("arenaLabels.challengeViews")}>
          <NavLink end to={arenaPath.challenges()} state={{ preserveArenaScroll: true }}>
            Fight card
          </NavLink>
          <Link
            to={arenaPath.mine()}
            state={{ preserveArenaScroll: true }}
            aria-current={inMine ? "page" : undefined}
          >
            Mine
            {waiting ? (
              <b className="arena-chips__count" aria-label={`${waiting} waiting for you`}>
                {waiting}
              </b>
            ) : null}
          </Link>
          <NavLink to={arenaPath.results()} state={{ preserveArenaScroll: true }}>
            Results
          </NavLink>
          <NavLink to={arenaPath.catalogue()} state={{ preserveArenaScroll: true }}>
            {CHALLENGE_TYPES.length} types
          </NavLink>
        </nav>
      )}
      <Suspense
        fallback={
          <p className="arena-canvas" role="status">
            Loading…
          </p>
        }
      >
        <Outlet context={{ ...mine, open }} />
      </Suspense>
    </div>
  );
}
