import { useRef, type MouseEvent, type TouchEvent } from "react";
import { TeamBadge, TeamExpandIcon, TeamMatchCard } from "@hooma/ui/team";
import {
  knockoutAdvancement,
  type TournamentDetail,
  type TournamentMatch,
} from "@hooma/contracts/tournaments";
import { useHoomaTranslation } from "@hooma/ui";
import { useTeamsText, type TeamsText } from "../teams/use-teams-text";
import { formatKickoff, groupRounds, roundLabel } from "./tournament-format";
import {
  matchKind,
  matchStatus,
  nextRoundOf,
  shootoutOf,
  sideText,
  totalRoundsOf,
  type Entries,
  type Side,
} from "./tournament-bracket";
import type { FixtureNavigation } from "./tournament-navigation";
import "./tournament-bracket.css";

/** Round by round: one round at a time, its fixtures as the shared match cards, and where the winners go. */
export function TournamentBracket({
  detail,
  activeRound,
  onRound,
  onOpenFull,
  onOpenFixture,
}: {
  detail: TournamentDetail;
  activeRound: number;
  onRound: (round: number) => void;
  onOpenFull: () => void;
  onOpenFixture: (navigation: FixtureNavigation) => void;
}) {
  const t = useTeamsText();
  const entries: Entries = new Map(detail.entries.map((entry) => [entry.id, entry]));
  const rounds = groupRounds(detail.matches);
  const totalRounds = totalRoundsOf(detail.matches);
  const roundNumbers = rounds.map(([number]) => number);
  const index = roundNumbers.indexOf(activeRound);
  const shown = rounds.find(([number]) => number === activeRound)?.[1] ?? [];
  const next = nextRoundOf(activeRound, totalRounds);
  const nextMatches = next ? (rounds.find(([number]) => number === next)?.[1] ?? []) : [];

  // Swipe moves between rounds; the arrows stay the accessible alternative. Mostly-vertical drags are scrolling.
  const touch = useRef<{ x: number; y: number } | null>(null);
  function swipeStart(event: TouchEvent<HTMLElement>) {
    const point = event.touches[0];
    touch.current =
      point && event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
  }
  function swipeEnd(event: TouchEvent<HTMLElement>) {
    const start = touch.current;
    const point = event.changedTouches[0];
    touch.current = null;
    if (!start || !point) return;
    const dx = point.clientX - start.x;
    const dy = point.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const target = roundNumbers[index + (dx < 0 ? 1 : -1)];
    if (target !== undefined) onRound(target);
  }

  // A click on a card's link opens the fixture inside the app (no full page load), remembering where to return.
  function openCard(event: MouseEvent<HTMLElement>) {
    const link = (event.target as Element).closest("a[href]");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    onOpenFixture({
      to: link.getAttribute("href") ?? "",
      returnTo: `/tournaments/${encodeURIComponent(detail.id)}`,
      returnState: { tab: "bracket", round: activeRound, scrollY: window.scrollY },
    });
  }

  return (
    <section className="tournament-bracket" aria-label={t("bracket")}>
      <div className="tournament-bracket__heading">
        <div>
          <h2>{t("bracket")}</h2>
          <p className="muted">{t("bracketHint")}</p>
        </div>
        {rounds.length > 0 ? (
          <button
            id="full-bracket-button"
            type="button"
            className="tournament-bracket__expand"
            aria-label={t("bracketOpenFull")}
            onClick={onOpenFull}
          >
            <TeamExpandIcon />
          </button>
        ) : null}
      </div>

      {rounds.length === 0 ? (
        <div className="tournaments-registration">
          <p>{t("bracketAccepted", { count: detail.acceptedTeams, total: detail.maxTeams })}</p>
          <p className="muted">
            {t("bracketLater")} {t("bracketSeeds")}
          </p>
        </div>
      ) : (
        <>
          <nav className="tournament-round-nav" aria-label={t("rounds")}>
            <button
              type="button"
              className="tournament-round-nav__arrow"
              aria-label={t("roundPrevious")}
              disabled={index <= 0}
              onClick={() => onRound(roundNumbers[index - 1] ?? activeRound)}
            >
              ‹
            </button>
            <strong aria-live="polite">{roundLabel(t, activeRound, totalRounds)}</strong>
            <button
              type="button"
              className="tournament-round-nav__arrow"
              aria-label={t("roundNext")}
              disabled={index < 0 || index >= roundNumbers.length - 1}
              onClick={() => onRound(roundNumbers[index + 1] ?? activeRound)}
            >
              ›
            </button>
          </nav>

          <ul
            className="tournaments-matches tournament-bracket__swipe"
            onClick={openCard}
            onTouchStart={swipeStart}
            onTouchEnd={swipeEnd}
          >
            {shown.map((match) => (
              <li key={match.id}>
                <RoundCard
                  match={match}
                  detail={detail}
                  entries={entries}
                  totalRounds={totalRounds}
                  href={`/tournaments/${encodeURIComponent(detail.id)}/matches/${encodeURIComponent(match.id)}`}
                />
              </li>
            ))}
          </ul>

          {next ? (
            <section className="tournament-next" aria-label={t("roundNext")}>
              <div className="tournament-next__heading">
                <strong>{t("roundNextNamed", { round: roundLabel(t, next, totalRounds) })}</strong>
                <button
                  type="button"
                  className="tournament-next__view"
                  onClick={() => onRound(next)}
                >
                  {t("roundView")} ›
                </button>
              </div>
              <ul onClick={openCard}>
                {nextMatches.map((match) => (
                  <li key={match.id}>
                    {match.homeEntryId && match.awayEntryId ? (
                      <a
                        className="tournament-next__match"
                        href={`/tournaments/${encodeURIComponent(detail.id)}/matches/${encodeURIComponent(match.id)}`}
                      >
                        <NextMatch match={match} entries={entries} totalRounds={totalRounds} />
                      </a>
                    ) : (
                      <span className="tournament-next__match">
                        <NextMatch match={match} entries={entries} totalRounds={totalRounds} />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {roundNumbers.length > 1 ? (
            <p className="muted tournament-bracket__hint">{t("bracketSwipe")}</p>
          ) : null}
        </>
      )}
    </section>
  );
}

/** "Carthage FC vs Winner of Semifinals 2", naming only what the server has recorded. */
function NextMatch({
  match,
  entries,
  totalRounds,
}: {
  match: TournamentMatch;
  entries: Entries;
  totalRounds: number;
}) {
  const t = useTeamsText();
  const side = (at: Side) => {
    const { name, placeholder } = sideText(t, match, at, entries, totalRounds);
    const entry = entries.get((at === "home" ? match.homeEntryId : match.awayEntryId) ?? "");
    return (
      <span className="tournament-next__side">
        {name ? (
          <TeamBadge
            name={name}
            src={entry?.team?.badgeUrl ?? null}
            className="tournament-next__crest"
          />
        ) : null}
        <span dir="auto">{name ?? placeholder}</span>
      </span>
    );
  };
  return (
    <>
      {side("home")} <small>{t("versus")}</small> {side("away")}
    </>
  );
}

/** "Winner meets Carthage FC" when the other side of the next match is already decided, else where it goes. */
function opponentAhead(
  t: TeamsText,
  match: TournamentMatch,
  detail: TournamentDetail,
  entries: Entries,
  totalRounds: number,
): string {
  const slot = knockoutAdvancement(match.round, match.position, totalRounds);
  const target = slot
    ? detail.matches.find((m) => m.round === slot.round && m.position === slot.position)
    : undefined;
  const otherId = target ? (slot?.side === "home" ? target.awayEntryId : target.homeEntryId) : null;
  const other = otherId ? entries.get(otherId)?.team?.name : undefined;
  return other
    ? t("winnerMeets", { team: other })
    : t("winnerAdvances", { round: roundLabel(t, match.round + 1, totalRounds) });
}

export function RoundCard({
  match,
  detail,
  entries,
  totalRounds,
  href,
}: {
  match: TournamentMatch;
  detail: TournamentDetail;
  entries: Entries;
  totalRounds: number;
  href: string;
}) {
  const t = useTeamsText();
  const { language } = useHoomaTranslation();
  const kind = matchKind(match);
  const status = matchStatus(t, match, kind);
  const side = (entryId: string | null) => {
    const entry = entryId ? entries.get(entryId) : undefined;
    if (!entry) return null;
    return entry.team
      ? { id: entry.team.id, name: entry.team.name, badgeUrl: entry.team.badgeUrl }
      : { id: entry.id, name: t("unavailableTeam"), badgeUrl: null };
  };
  const home = side(match.homeEntryId);
  const away = side(match.awayEntryId);
  const homeText = sideText(t, match, "home", entries, totalRounds);
  const awayText = sideText(t, match, "away", entries, totalRounds);
  const winner = match.winnerEntryId ? entries.get(match.winnerEntryId) : undefined;
  const winnerName = winner?.team?.name ?? t("unavailableTeam");
  const next = nextRoundOf(match.round, totalRounds);
  const pens = shootoutOf(t, match, entries)?.statement ?? null;

  // Only a recorded winner is named as advancing; an open match says where its winner goes.
  let advance: string | null = null;
  if (next !== null) {
    advance = winner
      ? t("teamAdvances", { team: winnerName, round: roundLabel(t, next, totalRounds) })
      : opponentAhead(t, match, detail, entries, totalRounds);
  } else if (winner) {
    advance = t("teamWonFinal", { team: winnerName });
  }
  const message = [pens, advance].filter(Boolean).join(" · ") || null;

  return (
    <TeamMatchCard
      eyebrow={`${roundLabel(t, match.round, totalRounds)} · ${match.position}`}
      statusLabel={status.label}
      statusTone={status.tone}
      home={home}
      away={away}
      homeOpenLabel={homeText.placeholder}
      awayOpenLabel={awayText.placeholder}
      centerLabel={
        kind === "played" ? `${match.homeScore}-${match.awayScore}` : kind === "bye" ? "—" : "VS"
      }
      dateLabel={
        kind === "bye"
          ? t("matchNotPlayed")
          : match.scheduledAt
            ? formatKickoff(match.scheduledAt, language)
            : t("matchUnscheduled")
      }
      venue={match.venueLabel}
      message={message}
      href={href}
    />
  );
}
