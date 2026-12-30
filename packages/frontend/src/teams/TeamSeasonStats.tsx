import { useEffect, useState } from "react";
import { FOOTBALL_FORMATS, footballFormatLabel } from "@hooma/contracts";
import type { FixtureFilters, TeamSeasonStatistics } from "@hooma/contracts/team-games";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../context";
import { request } from "../http";

const columns = [
  ["mp", "played"],
  ["w", "won"],
  ["d", "drawn"],
  ["l", "lost"],
  ["gf", "goalsFor"],
  ["ga", "goalsAgainst"],
  ["gd", "goalDifference"],
  ["pts", "points"],
] as const;

export function TeamSeasonStats({ teamId }: { readonly teamId: string }) {
  const { t } = useHoomaTranslation("common");
  const text = (key: string) => t(`arenaLeaderboard.${key}`);
  const { transport } = useHoomaFrontend();
  const year = new Date().getUTCFullYear();
  const [season, setSeason] = useState(year);
  const [format, setFormat] = useState<FixtureFilters["format"]>();
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<
    { status: "loading" | "failed" } | { status: "ready"; stats: TeamSeasonStatistics | null }
  >({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    const query = new URLSearchParams({ season: String(season) });
    if (format) query.set("format", format);
    void request<{ stats: TeamSeasonStatistics | null }>(
      transport,
      `/api/public/v1/teams/${encodeURIComponent(teamId)}/season-statistics?${query}`,
      { signal: controller.signal },
    )
      .then(({ stats }) => {
        if (!controller.signal.aborted) setState({ status: "ready", stats });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "failed" });
      });
    return () => controller.abort();
  }, [transport, teamId, season, format, retry]);
  const stats = state.status === "ready" ? state.stats : null;
  return (
    <section
      className="team-profile-lineup-section team-season-stats"
      aria-label={text("standings")}
    >
      <h2>{text("standings")}</h2>
      <div className="team-season-filters">
        <label>
          {text("season")}
          <select value={season} onChange={(e) => setSeason(Number(e.currentTarget.value))}>
            {Array.from({ length: year - 1900 + 1 }, (_, i) => year - i).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          {text("format")}
          <select
            value={format ?? ""}
            onChange={(e) =>
              setFormat(FOOTBALL_FORMATS.find((value) => value === e.currentTarget.value))
            }
          >
            <option value="">{text("allFormats")}</option>
            {FOOTBALL_FORMATS.map((value) => (
              <option key={value} value={value}>
                {footballFormatLabel(value)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {stats ? (
        <>
          <dl className="team-season-metrics">
            {columns.map(([label, key]) => (
              <div key={key}>
                <dt>{text(label)}</dt>
                <dd>{stats[key]}</dd>
              </div>
            ))}
          </dl>
          <div className="team-season-form">
            <span>{text("lastFive")}</span>
            {[...stats.lastFive].reverse().map((result, i) => (
              <span
                key={i}
                className="chip"
                data-result={result}
                aria-label={text(`form${result}`)}
              >
                {text(result.toLowerCase())}
              </span>
            ))}
          </div>
        </>
      ) : state.status === "loading" ? (
        <p role="status">{text("loading")}</p>
      ) : state.status === "failed" ? (
        <p role="alert">
          {text("failed")}{" "}
          <button type="button" className="button secondary" onClick={() => setRetry((n) => n + 1)}>
            {text("retry")}
          </button>
        </p>
      ) : (
        <p className="muted">{text("empty")}</p>
      )}
      <p className="muted">{text("officialRule")}</p>
    </section>
  );
}
