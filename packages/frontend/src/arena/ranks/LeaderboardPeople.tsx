import { useCallback } from "react";
import { UserAvatar } from "@hooma/ui/media";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import { resolveCanonicalUserPhotoUrl } from "../../user-photo";
import { arenaPath } from "../arena-path";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { usePublicList } from "../use-public-list";
import { readLeaderboardPeople } from "./leaderboard-api";
import { LeaderboardFoot } from "./LeaderboardFixtures";
import { useLeaderboardText } from "./leaderboard-text";

export function LeaderboardPeople({ view }: { readonly view: "players" | "athletes" }) {
  const { text, language } = useLeaderboardText();
  const { t } = useHoomaTranslation("athletes");
  const { transport } = useHoomaFrontend();
  const load = useCallback(
    async (_cursor: string | undefined, signal: AbortSignal) => ({
      ...(await readLeaderboardPeople(transport, view, signal)),
      nextCursor: null,
    }),
    [transport, view],
  );
  const list = usePublicList(load);
  const athlete = view === "athletes";
  const percent = new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 0 });
  return (
    <>
      <header className="leaderboard-section-heading">
        <h2>{text(athlete ? "topAthletes" : "topPlayers")}</h2>
        <small>{text("worldwideTop", { count: 20 })}</small>
      </header>
      <p className="leaderboard-scope">{text(athlete ? "athleteScope" : "playerScope")}</p>
      <ol className="leaderboard-people">
        {(list.items ?? []).map((person, i) => (
          <li key={person.username}>
            <Link
              className="leaderboard-person"
              to={
                athlete && person.athleteHref === "passport"
                  ? arenaPath.athlete(person.username)
                  : `/profile/${encodeURIComponent(person.username)}`
              }
            >
              <span className="leaderboard-rank">{i + 1}</span>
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
              <span className="leaderboard-rating">
                <b>{person.score}</b>
                <small>{text("score")}</small>
              </span>
              <span aria-hidden="true">›</span>
            </Link>
          </li>
        ))}
      </ol>
      <LeaderboardFoot list={list} empty={!list.items?.length} />
    </>
  );
}
