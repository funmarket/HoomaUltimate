import { useRef, type MouseEvent, type TouchEvent } from "react";
import { TeamBadge, TeamExpandIcon, TeamMatchCard } from "@hooma/ui/team";
import {
  knockoutAdvancement,
  type TournamentDetail,
  type TournamentMatch,
} from "@hooma/contracts/tournaments";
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
    <section className="tournament-bracket" aria-label="Bracket">
      <div className="tournament-bracket__heading">
        <div>
          <h2>Bracket</h2>
          <p className="muted">See who plays next and follow the winner.</p>
        </div>
        {rounds.length > 0 ? (
          <button
            id="full-bracket-button"
            type="button"
            className="tournament-bracket__expand"
            aria-label="Open full bracket"
            onClick={onOpenFull}
          >
            <TeamExpandIcon />
          </button>
        ) : null}
      </div>

      {rounds.length === 0 ? (
        <div className="tournaments-registration">
          <p>
            {detail.acceptedTeams} of {detail.maxTeams} teams accepted.
          </p>
          <p className="muted">
            The bracket appears when the organizer starts the tournament. Its fixtures come from the
            accepted teams in seed order.
          </p>
        </div>
      ) : (
        <>
          <nav className="tournament-round-nav" aria-label="Rounds">
            <button
              type="button"
              className="tournament-round-nav__arrow"
              aria-label="Previous round"
              disabled={index <= 0}
              onClick={() => onRound(roundNumbers[index - 1] ?? activeRound)}
            >
              ‹
            </button>
            <strong aria-live="polite">{roundLabel(activeRound, totalRounds)}</strong>
            <button
              type="button"
              className="tournament-round-nav__arrow"
              aria-label="Next round"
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
            <section className="tournament-next" aria-label="Next round">
              <div className="tournament-next__heading">
                <strong>Next round: {roundLabel(next, totalRounds)}</strong>
                <button
                  type="button"
                  className="tournament-next__view"
                  onClick={() => onRound(next)}
                >
                  View ›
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
            <p className="muted tournament-bracket__hint">
              Swipe between rounds or use the arrows.
            </p>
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
  const side = (at: Side) => {
    const { name, placeholder } = sideText(match, at, entries, totalRounds);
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
      {side("home")} <small>vs</small> {side("away")}
    </>
  );
}

/** "Winner meets Carthage FC" when the other side of the next match is already decided, else where it goes. */
function opponentAhead(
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
    ? `Winner meets ${other}`
    : `Winner advances to ${roundLabel(match.round + 1, totalRounds)}`;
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
  const kind = matchKind(match);
  const status = matchStatus(match, kind);
  const side = (entryId: string | null) => {
    const entry = entryId ? entries.get(entryId) : undefined;
    if (!entry) return null;
    return entry.team
      ? { id: entry.team.id, name: entry.team.name, badgeUrl: entry.team.badgeUrl }
      : { id: entry.id, name: "Unavailable team", badgeUrl: null };
  };
  const home = side(match.homeEntryId);
  const away = side(match.awayEntryId);
  const homeText = sideText(match, "home", entries, totalRounds);
  const awayText = sideText(match, "away", entries, totalRounds);
  const winner = match.winnerEntryId ? entries.get(match.winnerEntryId) : undefined;
  const winnerName = winner?.team?.name ?? "Unavailable team";
  const next = nextRoundOf(match.round, totalRounds);
  const pens = shootoutOf(match, entries)?.statement ?? null;

  // Only a recorded winner is named as advancing; an open match says where its winner goes.
  let advance: string | null = null;
  if (next !== null) {
    advance = winner
      ? `${winnerName} advances to ${roundLabel(next, totalRounds)}`
      : opponentAhead(match, detail, entries, totalRounds);
  } else if (winner) {
    advance = `${winnerName} won the ${roundLabel(match.round, totalRounds).toLowerCase()}`;
  }
  const message = [pens, advance].filter(Boolean).join(" · ") || null;

  return (
    <TeamMatchCard
      eyebrow={`${roundLabel(match.round, totalRounds)} · ${match.position}`}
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
          ? "No match is played"
          : match.scheduledAt
            ? formatKickoff(match.scheduledAt)
            : "Not scheduled"
      }
      venue={match.venueLabel}
      message={message}
      href={href}
    />
  );
}
