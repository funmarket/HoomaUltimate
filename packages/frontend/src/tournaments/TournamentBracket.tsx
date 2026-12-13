import type { MouseEvent } from "react";
import { TeamExpandIcon, TeamMatchCard } from "@hooma/ui";
import type { TournamentDetail, TournamentMatch } from "@hooma/contracts/tournaments";
import { formatKickoff, groupRounds, roundLabel } from "./tournament-format";
import {
  matchKind,
  matchStatus,
  nextRoundOf,
  sideText,
  totalRoundsOf,
  type Entries,
  type Side,
} from "./tournament-bracket";
import type { FixtureNavigation } from "./tournament-navigation";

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

          <ul className="tournaments-matches" onClick={openCard}>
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
              <ul>
                {nextMatches.map((match) => (
                  <li key={match.id}>{fixtureLine(match, entries, totalRounds)}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </section>
  );
}

/** "Carthage FC vs Winner of Semi-finals 2", naming only what the server has recorded. */
function fixtureLine(match: TournamentMatch, entries: Entries, totalRounds: number) {
  const parts = (["home", "away"] as const).map((side: Side) => {
    const text = sideText(match, side, entries, totalRounds);
    return text.name ?? text.placeholder;
  });
  return `${parts[0]} vs ${parts[1]}`;
}

function RoundCard({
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
  const pens =
    match.homePenalties !== null && match.awayPenalties !== null
      ? `Penalties ${match.homePenalties}-${match.awayPenalties}`
      : null;

  // Only a recorded winner is named as advancing; an open match says where its winner goes.
  let advance: string | null = null;
  if (next !== null) {
    advance = winner
      ? `${winnerName} advances to ${roundLabel(next, totalRounds)}`
      : `Winner advances to ${roundLabel(next, totalRounds)}`;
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
            ? formatKickoff(match.scheduledAt, detail.timezone)
            : "Kick-off not set"
      }
      venue={match.venueLabel}
      message={message}
      href={href}
    />
  );
}
