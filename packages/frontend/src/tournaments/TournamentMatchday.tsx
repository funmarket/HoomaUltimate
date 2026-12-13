import { useMemo } from "react";
import type { TournamentDetail, TournamentMatch } from "@hooma/contracts/tournaments";
import { viewerTimeZone } from "./tournament-format";

/** A bye advances without a played score: it is not a fixture a spectator can attend. */
function isBye(match: TournamentMatch): boolean {
  return match.winnerEntryId !== null && match.homeScore === null;
}

/**
 * The spectator's matchday: scheduled fixtures grouped by the viewer's own local day. Only official facts appear:
 * a played fixture shows its recorded score, and nothing is estimated or shown live.
 */
export function TournamentMatchday({ detail }: { detail: TournamentDetail }) {
  const viewer = viewerTimeZone();
  const zoneSuffix = viewer.known ? "" : " UTC";
  const names = useMemo(
    () =>
      new Map(detail.entries.map((entry) => [entry.id, entry.team?.name ?? "Unavailable team"])),
    [detail.entries],
  );
  const fixtures = detail.matches.filter((match) => !isBye(match));
  const dated = fixtures
    .filter((match) => match.scheduledAt !== null)
    .sort(
      (a, b) =>
        Date.parse(a.scheduledAt!) - Date.parse(b.scheduledAt!) ||
        a.round - b.round ||
        a.position - b.position,
    );
  const undated = fixtures.filter((match) => match.scheduledAt === null);

  const days = new Map<string, { label: string; matches: TournamentMatch[] }>();
  for (const match of dated) {
    const instant = new Date(match.scheduledAt!);
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: viewer.zone }).format(instant);
    const day = days.get(key) ?? {
      label:
        new Intl.DateTimeFormat(undefined, {
          timeZone: viewer.zone,
          weekday: "long",
          day: "numeric",
          month: "long",
        }).format(instant) + zoneSuffix,
      matches: [],
    };
    day.matches.push(match);
    days.set(key, day);
  }

  const side = (entryId: string | null) =>
    entryId ? (names.get(entryId) ?? "Unavailable team") : "To be decided";

  if (fixtures.length === 0) {
    return <p className="muted">Fixtures appear here once the organizer starts the tournament.</p>;
  }

  return (
    <div className="tournaments-matchday">
      {[...days.entries()].map(([key, day]) => (
        <section key={key} aria-label={day.label}>
          <h3>{day.label}</h3>
          <ul className="tournaments-history">
            {day.matches.map((match) => {
              const played = match.homeScore !== null && match.awayScore !== null;
              return (
                <li key={match.id}>
                  <strong>
                    {new Intl.DateTimeFormat(undefined, {
                      timeZone: viewer.zone,
                      hour: "numeric",
                      minute: "2-digit",
                    }).format(new Date(match.scheduledAt!))}
                    {zoneSuffix} · {side(match.homeEntryId)} vs {side(match.awayEntryId)}
                  </strong>
                  <span>
                    {played ? `Final ${match.homeScore}–${match.awayScore}` : "To play"}
                    {match.venueLabel ? ` · ${match.venueLabel}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {undated.length > 0 ? (
        <section aria-label="Kick-off not set">
          <h3>Kick-off not set</h3>
          <p className="muted">
            {undated.length} {undated.length === 1 ? "fixture has" : "fixtures have"} no kick-off
            yet.
          </p>
        </section>
      ) : null}
    </div>
  );
}
