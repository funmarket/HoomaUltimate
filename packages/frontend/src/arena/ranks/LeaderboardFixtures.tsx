import { useCallback, useState } from "react";
import { footballFormatLabel } from "@hooma/contracts";
import type { FixtureFilters, PublicTeamFixture } from "@hooma/contracts/team-games";
import { TeamBadge } from "@hooma/ui/team";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import { isElapsedUnfinishedFixture, publicFixtureHref } from "../../teams/public-team-fixtures";
import { PublicListFoot } from "../PublicListFoot";
import { usePublicList } from "../use-public-list";
import { readLeaderboardMatches, readLeaderboardTable } from "./leaderboard-api";
import { useLeaderboardText } from "./leaderboard-text";

const stages = ["all", "live", "upcoming", "results"] as const;
type Stage = (typeof stages)[number];

function stageOf(game: PublicTeamFixture): Exclude<Stage, "all"> {
  if (game.inProgress) return "live";
  if (["COMPLETED", "CANCELLED", "ABANDONED", "DECLINED"].includes(game.status)) return "results";
  return "upcoming";
}

function TeamSide({
  side,
  score,
}: {
  readonly side: PublicTeamFixture["home"];
  readonly score?: number | undefined;
}) {
  const { text } = useLeaderboardText();
  const name = side?.name ?? text("teamUnavailable");
  return (
    <span className="leaderboard-side">
      <TeamBadge name={name} src={side?.badgeUrl} />
      <span dir="auto">{name}</span>
      <strong>{score ?? "–"}</strong>
    </span>
  );
}

export function LeaderboardMatches({ filters }: { readonly filters: FixtureFilters }) {
  const { transport } = useHoomaFrontend();
  const { text, language } = useLeaderboardText();
  const [stage, setStage] = useState<Stage>("all");
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      readLeaderboardMatches(transport, cursor, filters, signal),
    [transport, filters],
  );
  const list = usePublicList(load);
  const groups = new Map<
    string,
    { stage: Exclude<Stage, "all">; date: string | null; games: PublicTeamFixture[] }
  >();
  const now = Date.now();
  for (const game of list.items ?? []) {
    if (isElapsedUnfinishedFixture(game, now)) continue;
    const current = stageOf(game);
    if (stage !== "all" && stage !== current) continue;
    const date = game.startsAt?.slice(0, 10) ?? null;
    const key = `${current}:${date ?? ""}`;
    const group = groups.get(key) ?? { stage: current, date, games: [] };
    group.games.push(game);
    groups.set(key, group);
  }
  const time = new Intl.DateTimeFormat(language, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const date = new Intl.DateTimeFormat(language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return (
    <>
      <header className="leaderboard-section-heading">
        <h2>{text("matches")}</h2>
        <small>{text("seasonValue", { season: filters.season })}</small>
      </header>
      <div className="arena-chips leaderboard-chips" role="group" aria-label={text("status")}>
        {stages.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={stage === key}
            onClick={() => setStage(key)}
          >
            {text(key)}
          </button>
        ))}
      </div>
      {[...groups.values()]
        .sort(
          (a, b) =>
            stages.indexOf(a.stage) - stages.indexOf(b.stage) ||
            (a.stage === "results"
              ? (b.date ?? "").localeCompare(a.date ?? "")
              : (a.date ?? "").localeCompare(b.date ?? "")),
        )
        .map((group) => (
          <section className="leaderboard-group" key={`${group.stage}:${group.date}`}>
            <h3>
              {group.date ? date.format(new Date(group.date)) : text("unscheduled")} ·{" "}
              {text(group.stage === "live" ? "inProgress" : group.stage)}
            </h3>
            <div className="leaderboard-match-grid">
              {[...group.games]
                .sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? ""))
                .map((game) => (
                  <Link
                    key={`${game.kind}:${game.id}`}
                    className="leaderboard-match"
                    to={publicFixtureHref(game)}
                  >
                    <span className="leaderboard-match-teams">
                      <TeamSide side={game.home} score={game.score?.home} />
                      <TeamSide side={game.away} score={game.score?.away} />
                    </span>
                    <span className="leaderboard-match-meta">
                      <strong data-live={group.stage === "live"}>
                        {group.stage === "live"
                          ? text("live")
                          : game.status === "COMPLETED"
                            ? text("ft")
                            : group.stage === "results"
                              ? text(game.status.toLowerCase())
                              : game.startsAt
                                ? time.format(new Date(game.startsAt))
                                : "–"}
                      </strong>
                      {footballFormatLabel(game.format)}
                    </span>
                    <span className="leaderboard-match-competition">
                      <span dir="auto">{game.tournament?.name ?? text("teamChallenge")}</span>
                      {game.score ? <span>✓ {text("confirmed")}</span> : null}
                    </span>
                  </Link>
                ))}
            </div>
          </section>
        ))}
      <LeaderboardFoot
        list={list}
        empty={groups.size === 0}
        countryFiltered={Boolean(filters.venueCountry)}
        countryEmptyKey="matchesCountryEmpty"
      />
    </>
  );
}

export function LeaderboardFoot({
  list,
  empty,
  countryFiltered = false,
  countryEmptyKey = "countryEmpty",
}: {
  readonly countryFiltered?: boolean;
  readonly countryEmptyKey?: string;
  readonly list: ReturnType<typeof usePublicList<unknown>>;
  readonly empty: boolean;
}) {
  const { text } = useLeaderboardText();
  return (
    <PublicListFoot
      list={list}
      messages={{
        failed: text("failed"),
        loading: text("loading"),
        more: text("more"),
        retry: text("retry"),
      }}
      empty={empty ? text(countryFiltered ? countryEmptyKey : "empty") : null}
    />
  );
}

const columns = ["mp", "w", "d", "l", "gf", "ga", "gd", "pts", "lastFive"] as const;
const symbols = { W: "✓", D: "–", L: "×" } as const;

export function LeaderboardTable({
  filters,
  countryName,
  formatName,
}: {
  readonly filters: FixtureFilters;
  readonly countryName: string;
  readonly formatName: string;
}) {
  const { transport } = useHoomaFrontend();
  const { text } = useLeaderboardText();
  const load = useCallback(
    async (_cursor: string | undefined, signal: AbortSignal) => ({
      ...(await readLeaderboardTable(transport, filters, signal)),
      nextCursor: null,
    }),
    [transport, filters],
  );
  const list = usePublicList(load);
  return (
    <>
      <header className="leaderboard-section-heading">
        <h2>{text("standings")}</h2>
        <small>{text("topSeason", { count: 20, season: filters.season })}</small>
      </header>
      <p className="leaderboard-scope">
        {countryName} · {formatName}
      </p>
      {list.items?.length ? (
        <div
          className="leaderboard-table-wrap"
          tabIndex={0}
          role="region"
          aria-label={text("standings")}
        >
          <table className="leaderboard-table">
            <thead>
              <tr>
                <th scope="col">{text("club")}</th>
                {columns.map((column) => (
                  <th key={column} scope="col">
                    {text(column)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.items.map((row) => (
                <tr key={row.team.id}>
                  <th scope="row">
                    <Link to={`/teams/${encodeURIComponent(row.team.id)}`}>
                      <span>{row.rank}</span>
                      <TeamBadge name={row.team.name} src={row.team.badgeUrl} />
                      <span dir="auto">{row.team.name}</span>
                    </Link>
                  </th>
                  <td>{row.played}</td>
                  <td>{row.won}</td>
                  <td>{row.drawn}</td>
                  <td>{row.lost}</td>
                  <td>{row.goalsFor}</td>
                  <td>{row.goalsAgainst}</td>
                  <td>
                    {row.goalDifference > 0 ? "+" : ""}
                    {row.goalDifference}
                  </td>
                  <td className="leaderboard-points">{row.points}</td>
                  <td>
                    <span className="leaderboard-form">
                      {[...row.lastFive].reverse().map((result, i) => (
                        <span
                          key={i}
                          data-result={result}
                          title={text(`form${result}`)}
                          aria-label={text(`form${result}`)}
                        >
                          {symbols[result]}
                        </span>
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <LeaderboardFoot
        list={list}
        empty={!list.items?.length}
        countryFiltered={Boolean(filters.country)}
      />
      <p className="leaderboard-rule">✓ {text("officialRule")}</p>
    </>
  );
}
