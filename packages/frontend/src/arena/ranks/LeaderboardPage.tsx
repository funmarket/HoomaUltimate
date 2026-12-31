import { useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { FOOTBALL_FORMATS, footballFormatLabel } from "@hooma/contracts";
import { COUNTRY_CODES, countryCodeSchema, type CountryCode } from "@hooma/contracts/countries";
import type { FixtureFilters } from "@hooma/contracts/team-games";
import type { PlayerCardWindow } from "../arena-context";
import { LeaderboardMatches, LeaderboardTable } from "./LeaderboardFixtures";
import { LeaderboardPeople } from "./LeaderboardPeople";
import { useLeaderboardText } from "./leaderboard-text";

const views = ["matches", "table", "players", "athletes"] as const;
type View = (typeof views)[number];

export function LeaderboardPage({
  PlayerCard,
}: {
  readonly PlayerCard?: PlayerCardWindow | undefined;
}) {
  const { text, language } = useLeaderboardText();
  const [query] = useSearchParams();
  const { pathname } = useLocation();
  const view = views.find((id) => id === query.get("view")) ?? "matches";
  const year = new Date().getUTCFullYear();
  const [season, setSeason] = useState(year);
  const [country, setCountry] = useState<CountryCode | undefined>();
  const [format, setFormat] = useState<FixtureFilters["format"]>();
  const tableFilters = useMemo(() => ({ season, country, format }), [season, country, format]);
  const matchFilters = useMemo(
    () => ({ season, venueCountry: country, format }),
    [season, country, format],
  );
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames(language, { type: "region" });
    const compare = new Intl.Collator(language);
    return COUNTRY_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) =>
      compare.compare(a.name, b.name),
    );
  }, [language]);
  const seasons = Array.from({ length: year - 1900 + 1 }, (_, i) => year - i);
  const countryName = countries.find((row) => row.code === country)?.name ?? text("worldwide");
  const formatName = format ? footballFormatLabel(format) : text("allFormats");
  const link = (value: View) => (value === "matches" ? pathname : `${pathname}?view=${value}`);
  return (
    <section className="arena-leaderboard" aria-labelledby="leaderboard-title">
      <header className="leaderboard-title">
        <h2 id="leaderboard-title">{text("title")}</h2>
        <small>{text("competition")}</small>
      </header>
      <nav className="arena-seg leaderboard-views" aria-label={text("views")}>
        {views.map((value) => (
          <Link key={value} to={link(value)} aria-current={value === view ? "page" : undefined}>
            {text(value)}
          </Link>
        ))}
      </nav>
      {view === "matches" || view === "table" ? (
        <div className="leaderboard-filters">
          <label>
            {text("season")}
            <select
              value={season}
              onChange={(event) => setSeason(Number(event.currentTarget.value))}
            >
              {seasons.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text(view === "matches" ? "matchCountry" : "teamCountry")}
            <select
              value={country ?? ""}
              onChange={(event) =>
                setCountry(countryCodeSchema.safeParse(event.currentTarget.value).data)
              }
            >
              <option value="">{text("worldwide")}</option>
              {countries.map((value) => (
                <option key={value.code} value={value.code}>
                  {value.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text("format")}
            <select
              value={format ?? ""}
              onChange={(event) =>
                setFormat(FOOTBALL_FORMATS.find((value) => value === event.currentTarget.value))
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
      ) : null}
      {view === "matches" ? <LeaderboardMatches filters={matchFilters} /> : null}
      {view === "table" ? (
        <LeaderboardTable
          filters={tableFilters}
          countryName={countryName}
          formatName={formatName}
        />
      ) : null}
      {view === "players" || view === "athletes" ? (
        <LeaderboardPeople key={view} view={view} PlayerCard={PlayerCard} />
      ) : null}
    </section>
  );
}
