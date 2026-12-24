import { useMemo } from "react";
import { TeamMatchCard } from "@hooma/ui/team";
import type { TournamentDetail, TournamentMatch } from "@hooma/contracts/tournaments";
import { useHoomaTranslation } from "@hooma/ui";
import { useTeamsText } from "../teams/use-teams-text";
import { dateLocale, fixtureRoundLabel, formatKickoff, viewerTimeZone } from "./tournament-format";

/** A bye advances without a played score: it is not a fixture a spectator can attend. */
function isBye(match: TournamentMatch): boolean {
  return match.winnerEntryId !== null && match.homeScore === null;
}

type Side = { id: string; name: string; badgeUrl: string | null } | null;

/**
 * The spectator's matchday: scheduled fixtures grouped by the viewer's own local day, shown as the shared match
 * cards. Only official facts appear: a played fixture shows its recorded score, and nothing is estimated or live.
 * Opening a card goes to the canonical fixture page through `onOpen`, which owns the return state.
 */
export function TournamentMatchday({
  detail,
  onOpen,
}: {
  detail: TournamentDetail;
  onOpen: (match: TournamentMatch) => void;
}) {
  const t = useTeamsText();
  const unavailable = t("unavailableTeam");
  const { language } = useHoomaTranslation();
  const viewer = viewerTimeZone();
  const zoneSuffix = viewer.known ? "" : " UTC";
  const sides = useMemo(
    () =>
      new Map(
        detail.entries.map((entry) => [
          entry.id,
          entry.team
            ? { id: entry.team.id, name: entry.team.name, badgeUrl: entry.team.badgeUrl }
            : { id: entry.id, name: unavailable, badgeUrl: null },
        ]),
      ),
    [detail.entries, unavailable],
  );
  const totalRounds = Math.max(1, ...detail.matches.map((match) => match.round));
  const fixtures = detail.matches.filter((match) => !isBye(match));
  const dated = fixtures
    .filter((match) => match.scheduledAt !== null)
    .sort(
      (a, b) =>
        Date.parse(a.scheduledAt!) - Date.parse(b.scheduledAt!) ||
        a.round - b.round ||
        a.position - b.position,
    );
  const undated = fixtures
    .filter((match) => match.scheduledAt === null)
    .sort((a, b) => a.round - b.round || a.position - b.position);

  const days = new Map<string, { label: string; matches: TournamentMatch[] }>();
  for (const match of dated) {
    const instant = new Date(match.scheduledAt!);
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: viewer.zone }).format(instant);
    const day = days.get(key) ?? {
      label:
        new Intl.DateTimeFormat(dateLocale(language), {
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

  const side = (entryId: string | null): Side =>
    entryId ? (sides.get(entryId) ?? { id: entryId, name: unavailable, badgeUrl: null }) : null;

  const card = (match: TournamentMatch) => {
    const played = match.homeScore !== null && match.awayScore !== null;
    return (
      <TeamMatchCard
        key={match.id}
        eyebrow={`${fixtureRoundLabel(t, match.round, totalRounds, detail.competition)} · ${match.position}`}
        statusLabel={t(
          played ? "gameScoreFinal" : match.scheduledAt ? "matchToPlay" : "matchUnscheduled",
        )}
        statusTone={played ? "accent" : "neutral"}
        home={side(match.homeEntryId)}
        away={side(match.awayEntryId)}
        openLabel={t("matchUndecided")}
        centerLabel={played ? `${match.homeScore}-${match.awayScore}` : "VS"}
        dateLabel={
          match.scheduledAt ? formatKickoff(match.scheduledAt, language) : t("matchUnscheduled")
        }
        venue={match.venueLabel}
      >
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          onClick={() => onOpen(match)}
        >
          {t("fixtureOpen")}
        </button>
      </TeamMatchCard>
    );
  };

  if (fixtures.length === 0) {
    return <p className="muted">{t("fixturesLater")}</p>;
  }

  return (
    <div className="tournaments-matchday">
      {[...days.entries()].map(([key, day]) => (
        <section key={key} aria-label={day.label}>
          <h3>{day.label}</h3>
          {day.matches.map(card)}
        </section>
      ))}
      {undated.length > 0 ? (
        <section aria-label={t("matchUnscheduled")}>
          <h3>{t("matchUnscheduled")}</h3>
          {undated.map(card)}
        </section>
      ) : null}
    </div>
  );
}
