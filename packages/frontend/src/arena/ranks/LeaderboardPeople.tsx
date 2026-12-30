import { Suspense, useCallback, useEffect, useState } from "react";
import { UserAvatar } from "@hooma/ui/media";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import { resolveCanonicalUserPhotoUrl } from "../../user-photo";
import type { CanonicalPublicProfile } from "../../profile-api";
import { useIdentityScope } from "../../identity-scope";
import type { PlayerCardWindow } from "../arena-context";
import { arenaPath } from "../arena-path";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { useAthletesText } from "../../athletes/use-athletes-text";
import { usePublicList } from "../use-public-list";
import { readLeaderboardPeople } from "./leaderboard-api";
import { LeaderboardFoot } from "./LeaderboardFixtures";
import { useLeaderboardText } from "./leaderboard-text";

export function LeaderboardPeople({
  view,
  PlayerCard,
}: {
  readonly view: "players" | "athletes";
  readonly PlayerCard?: PlayerCardWindow | undefined;
}) {
  const { text, language } = useLeaderboardText();
  const { t } = useAthletesText();
  const athlete = view === "athletes";
  const accountId = useIdentityScope();
  const [opened, setOpened] = useState<{
    presentation: CanonicalPublicProfile["presentation"];
    accountId: typeof accountId;
  } | null>(null);
  useEffect(() => {
    if (athlete) void prepareInterfaceOverlay("athletes", language).catch(() => undefined);
  }, [athlete, language]);
  const { transport } = useHoomaFrontend();
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      readLeaderboardPeople(transport, view, cursor, signal),
    [transport, view],
  );
  const list = usePublicList(load);
  const percent = new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 0 });
  return (
    <>
      <header className="leaderboard-section-heading">
        <h2>{text(athlete ? "athletes" : "topPlayers")}</h2>
        <small>{athlete ? text("worldwide") : text("worldwideTop", { count: 20 })}</small>
      </header>
      <p className="leaderboard-scope">{text(athlete ? "athleteScope" : "playerScope")}</p>
      <ol className="leaderboard-people" data-view={view}>
        {(list.items ?? []).map((person, i) => {
          const contents = (
            <>
              {athlete ? null : <span className="leaderboard-rank">{i + 1}</span>}
              <span className="leaderboard-avatar">
                <UserAvatar
                  src={resolveCanonicalUserPhotoUrl(person.photoUrl, transport.baseUrl)}
                  displayName={person.displayName}
                />
              </span>
              <span className="leaderboard-person-name">
                <span>
                  <b dir="auto">{person.displayName}</b>
                  {athlete && person.sports[0] ? <em>{t(`sport${person.sports[0]}`)}</em> : null}
                </span>
                <small>
                  {athlete
                    ? person.played
                      ? text("teamWinRate", {
                          rate: percent.format(person.wins / person.played),
                          wins: person.wins,
                          losses: person.losses,
                        })
                      : null
                    : [...person.positions, person.team].filter(Boolean).join(" · ")}
                </small>
              </span>
              {person.score !== null && !athlete ? (
                <span className="leaderboard-rating">
                  <b>{person.score}</b>
                  <small>{text("score")}</small>
                </span>
              ) : null}
              <span aria-hidden="true">›</span>
            </>
          );
          return (
            <li key={person.username}>
              {!athlete && PlayerCard ? (
                <button
                  type="button"
                  className="leaderboard-person"
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    event.currentTarget.focus();
                    setOpened({
                      accountId,
                      presentation: {
                        username: person.username,
                        displayName: person.displayName,
                        photoUrl: person.photoUrl,
                        bio: null,
                      },
                    });
                  }}
                >
                  {contents}
                </button>
              ) : (
                <Link
                  className={
                    athlete
                      ? "leaderboard-person leaderboard-person--athlete"
                      : "leaderboard-person"
                  }
                  to={
                    athlete && person.athleteHref === "passport"
                      ? arenaPath.athlete(person.username)
                      : `/profile/${encodeURIComponent(person.username)}`
                  }
                >
                  {contents}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
      {!athlete && PlayerCard && opened && opened.accountId === accountId ? (
        <Suspense fallback={null}>
          <PlayerCard
            key={opened.presentation.username}
            presentation={opened.presentation}
            onClose={() => setOpened(null)}
          />
        </Suspense>
      ) : null}
      <LeaderboardFoot list={list} empty={!list.items?.length} />
    </>
  );
}
