import { useCallback, useEffect } from "react";
import { UserAvatar } from "@hooma/ui/media";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import { resolveCanonicalUserPhotoUrl } from "../../user-photo";
import { arenaPath } from "../arena-path";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { useAthletesText } from "../../athletes/use-athletes-text";
import { usePublicList } from "../use-public-list";
import { readLeaderboardPeople } from "./leaderboard-api";
import { LeaderboardFoot } from "./LeaderboardFixtures";
import { useLeaderboardText } from "./leaderboard-text";

export function LeaderboardPeople({ view }: { readonly view: "players" | "athletes" }) {
  const { text, language } = useLeaderboardText();
  const { t } = useAthletesText();
  const athlete = view === "athletes";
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
        {(list.items ?? []).map((person, i) => (
          <li key={person.username}>
            <Link
              className={
                athlete ? "leaderboard-person leaderboard-person--athlete" : "leaderboard-person"
              }
              to={
                athlete && person.athleteHref === "passport"
                  ? arenaPath.athlete(person.username)
                  : `/profile/${encodeURIComponent(person.username)}`
              }
            >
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
            </Link>
          </li>
        ))}
      </ol>
      <LeaderboardFoot list={list} empty={!list.items?.length} />
    </>
  );
}
