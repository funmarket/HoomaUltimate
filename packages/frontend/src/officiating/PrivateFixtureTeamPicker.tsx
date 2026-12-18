import { useEffect, useRef, useState } from "react";
import type { PublicTeamSummary } from "../api";
import type { createTeamsApi } from "../teams/api";

type TeamChoice = Pick<PublicTeamSummary, "id" | "name" | "city" | "badgeUrl">;

export type PrivateTeamDraft =
  { kind: "EXTERNAL"; name: string } | { kind: "HOOMA"; team: TeamChoice | null };

export function PrivateFixtureTeamPicker({
  side,
  value,
  onChange,
  searchTeams,
  busy,
  isArabic,
}: {
  side: "Home" | "Away";
  value: PrivateTeamDraft;
  onChange: (value: PrivateTeamDraft) => void;
  searchTeams: ReturnType<typeof createTeamsApi>["publicList"];
  busy: boolean;
  isArabic: boolean;
}) {
  const [search, setSearch] = useState("");
  const searchField = useRef<HTMLInputElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"search" | "change" | null>(null);
  const [revision, setRevision] = useState(0);
  const [results, setResults] = useState<{
    search: string;
    revision: number;
    items: TeamChoice[] | null;
  } | null>(null);
  const browsing = value.kind === "HOOMA" && value.team === null;
  const query = search.trim();
  useEffect(() => {
    const target = focusNext.current === "search" ? searchField.current : changeButton.current;
    if (!focusNext.current || !target) return;
    focusNext.current = null;
    target.focus({ preventScroll: true });
  }, [value]);
  useEffect(() => {
    if (!browsing || query.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchTeams({ search: query, limit: 12 }, controller.signal).then(
        ({ items }) => {
          if (!controller.signal.aborted) setResults({ search: query, revision, items });
        },
        () => {
          if (!controller.signal.aborted) setResults({ search: query, revision, items: null });
        },
      );
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [browsing, query, revision, searchTeams]);

  const title = isArabic ? (side === "Home" ? "الفريق الأول" : "الفريق الثاني") : `${side} team`;
  const current = results?.search === query && results.revision === revision ? results : null;
  const options = current?.items;
  return (
    <fieldset className="private-referee__side" disabled={busy}>
      <legend>{title}</legend>
      <label className="hooma-field">
        {isArabic ? "اختار نوع الفريق" : "Team source"}
        <select
          value={value.kind}
          onChange={(event) => {
            setSearch("");
            setResults(null);
            onChange(
              event.target.value === "HOOMA"
                ? { kind: "HOOMA", team: null }
                : { kind: "EXTERNAL", name: "" },
            );
          }}
        >
          <option value="HOOMA">{isArabic ? "فريق من HOOMA" : "Select HOOMA Team"}</option>
          <option value="EXTERNAL">{isArabic ? "فريق من خارج HOOMA" : "External Team"}</option>
        </select>
      </label>
      {value.kind === "EXTERNAL" ? (
        <label className="hooma-field">
          {isArabic ? "اسم الفريق" : `${side} team name`}
          <input
            required
            dir="auto"
            maxLength={100}
            value={value.name}
            onChange={(event) => onChange({ kind: "EXTERNAL", name: event.target.value })}
          />
        </label>
      ) : value.team ? (
        <div className="private-referee__team-choice">
          <TeamIdentity team={value.team} />
          <button
            type="button"
            className="referee-board-panel__action"
            onClick={() => {
              focusNext.current = "search";
              setResults(null);
              onChange({ kind: "HOOMA", team: null });
            }}
          >
            {isArabic ? "بدّل" : "Change"}
          </button>
        </div>
      ) : (
        <>
          <label className="hooma-field">
            {isArabic ? "لوّج على فريق" : "Search HOOMA Teams"}
            <input
              ref={searchField}
              type="search"
              autoComplete="off"
              dir="auto"
              value={search}
              maxLength={80}
              onChange={(event) => {
                if (event.target.value.trim() !== query) setResults(null);
                setSearch(event.target.value);
              }}
            />
          </label>
          {query.length < 2 ? (
            <p>{isArabic ? "اكتب حرفين على الأقل." : "Enter at least two letters."}</p>
          ) : !current ? (
            <p role="status">{isArabic ? "نلوّجوا على الفرق…" : "Searching for Teams…"}</p>
          ) : current.items === null ? (
            <div>
              <p role="alert">{isArabic ? "ما نجمناش نجيبو الفرق." : "Couldn't load Teams."}</p>
              <button
                type="button"
                className="referee-board-panel__action"
                onClick={() => setRevision((value) => value + 1)}
              >
                {isArabic ? "عاود جرّب" : "Try again"}
              </button>
            </div>
          ) : options?.length ? (
            <ul className="private-referee__team-results">
              {options.map((team) => (
                <li key={team.id}>
                  <button
                    type="button"
                    className="referee-board-panel__action private-referee__team-choice"
                    onClick={() => {
                      focusNext.current = "change";
                      onChange({ kind: "HOOMA", team });
                    }}
                  >
                    <TeamIdentity team={team} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status">{isArabic ? "ما لقيناش فريق." : "No matching Teams."}</p>
          )}
        </>
      )}
    </fieldset>
  );
}

function TeamIdentity({ team }: { team: TeamChoice }) {
  return (
    <span className="private-referee__team-choice">
      {team.badgeUrl ? <img src={team.badgeUrl} alt="" loading="lazy" /> : null}
      <bdi>
        {team.name}
        {team.city ? ` · ${team.city}` : null}
      </bdi>
    </span>
  );
}
