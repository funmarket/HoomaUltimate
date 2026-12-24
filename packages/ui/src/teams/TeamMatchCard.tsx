import type { MouseEventHandler, ReactNode } from "react";
import { TeamCalendarIcon, TeamPinIcon } from "./TeamCardIcons.js";
import { UserAvatar } from "../media/UserAvatar.js";
import { TeamBadge } from "./TeamMedia.js";

export interface TeamMatchCardSide {
  readonly id: string;
  readonly name: string;
  readonly badgeUrl?: string | null | undefined;
  /** Completed games, shown as "GM: n". Omitted on challenge cards. */
  readonly gamesPlayed?: number | undefined;
  readonly coach?:
    { readonly displayName: string; readonly photoUrl: string | null } | null | undefined;
  readonly community?: { readonly name: string } | null | undefined;
}

export interface TeamMatchCardProps {
  /** Short context above the sides, e.g. "Incoming". */
  readonly eyebrow?: string;
  /** A match known by its name only: shown in place of the two sides. */
  readonly title?: string | null | undefined;
  readonly statusLabel: string;
  readonly statusTone?: "accent" | "gold" | "neutral";
  /** A side that is not decided yet (a later bracket slot, a bye) is `null`: no crest or name is invented. */
  readonly home: TeamMatchCardSide | null;
  readonly away: TeamMatchCardSide | null;
  /** Optional canonical Team destinations; external and unresolved sides remain unlinked. */
  readonly homeHref?: string | undefined;
  readonly awayHref?: string | undefined;
  readonly onTeamClick?: MouseEventHandler<HTMLAnchorElement> | undefined;
  readonly phaseLabel?: string | undefined;
  readonly clockLabel?: string | undefined;
  /** What a screen reader calls the clock, in the screen's language. */
  readonly clockName?: string | undefined;
  readonly minimumLabel?: string | undefined;
  /** In-fixture score context. Not a second clock or match control. */
  readonly scoreboardSupplement?: ReactNode;
  readonly scoreVisible?: boolean | undefined;
  readonly paused?: boolean | undefined;
  /** Text for a `null` side, e.g. "To be decided" or "Bye". */
  readonly openLabel?: string;
  /** Per-side text for a `null` side, e.g. "Winner of Semi-final 2"; falls back to `openLabel`. */
  readonly homeOpenLabel?: string;
  readonly awayOpenLabel?: string;
  /** Replaces "VS" between the crests, e.g. the score of a played match. */
  readonly centerLabel?: string;
  readonly dateLabel: string;
  readonly formatLabel?: string | null;
  readonly venue?: string | null;
  readonly message?: string | null;
  /** When set, the whole card opens this match. */
  readonly href?: string;
  /** Action row: links and buttons styled by the card. */
  readonly children?: ReactNode;
}

function Side({
  team,
  openLabel,
  href,
  onClick,
}: {
  readonly team: TeamMatchCardSide | null;
  readonly openLabel: string;
  readonly href?: string | undefined;
  readonly onClick?: MouseEventHandler<HTMLAnchorElement> | undefined;
}) {
  if (!team) {
    return (
      <div className="team-match-card__side team-match-card__side--open">
        <span className="team-media-badge team-match-card__open-crest" aria-hidden="true">
          ?
        </span>
        <strong>{openLabel}</strong>
      </div>
    );
  }
  // Game cards (gamesPlayed given) keep every row present on both sides so the rows line up.
  const detailed = team.gamesPlayed !== undefined;
  const identity = (
    <>
      <TeamBadge name={team.name} src={team.badgeUrl} className="team-match-card__badge" />
      <strong>{team.name}</strong>
    </>
  );
  return (
    <div className="team-match-card__side">
      {href ? (
        <a className="team-match-card__identity-link" href={href} onClick={onClick}>
          {identity}
        </a>
      ) : (
        identity
      )}
      {detailed ? (
        <>
          <span className="team-match-card__community">{team.community?.name ?? "—"}</span>
          <span className="team-match-card__stat">GM: {team.gamesPlayed}</span>
          <span className="team-match-card__coach">
            {team.coach ? (
              <>
                <UserAvatar
                  src={team.coach.photoUrl}
                  displayName={team.coach.displayName}
                  fallbackClassName="team-match-card__coach-initials"
                />
                <span>
                  <small>Coach</small>
                  <b>{team.coach.displayName}</b>
                </span>
              </>
            ) : null}
          </span>
        </>
      ) : null}
    </div>
  );
}

/** One card for Team challenges and games: two crests on the shared artwork, then when and where. */
export function TeamMatchCard({
  eyebrow,
  title,
  statusLabel,
  statusTone = "neutral",
  home,
  away,
  homeHref,
  awayHref,
  onTeamClick,
  openLabel = "To be decided",
  homeOpenLabel = openLabel,
  awayOpenLabel = openLabel,
  centerLabel = "VS",
  phaseLabel,
  clockLabel,
  clockName = "Match clock",
  minimumLabel,
  scoreboardSupplement,
  scoreVisible,
  paused,
  dateLabel,
  formatLabel,
  venue,
  message,
  href,
  children,
}: TeamMatchCardProps) {
  return (
    <article className="team-match-card">
      {href ? (
        <a
          className="team-match-card__link"
          href={href}
          aria-label={`${home?.name ?? openLabel} vs ${away?.name ?? openLabel}`}
        />
      ) : null}
      <div className="team-match-card__top">
        <span className="team-match-card__eyebrow">{eyebrow ?? ""}</span>
        <span className={`team-match-card__status team-match-card__status--${statusTone}`}>
          {statusLabel}
        </span>
      </div>
      {phaseLabel ? <p className="team-match-card__phase">{phaseLabel}</p> : null}
      {title ? (
        <strong className="team-match-card__title" dir="auto">
          {title}
        </strong>
      ) : (
        <div className="team-match-card__teams">
          <Side team={home} openLabel={homeOpenLabel} href={homeHref} onClick={onTeamClick} />
          <span className="team-match-card__vs" data-score={scoreVisible || undefined}>
            {centerLabel}
          </span>
          <Side team={away} openLabel={awayOpenLabel} href={awayHref} onClick={onTeamClick} />
        </div>
      )}
      {clockLabel ? (
        <p
          className="team-match-card__clock"
          data-paused={paused || undefined}
          aria-label={clockName}
        >
          <bdi>{clockLabel}</bdi>
          {minimumLabel ? <small className="team-match-card__minimum">{minimumLabel}</small> : null}
        </p>
      ) : null}
      {scoreboardSupplement}
      <ul className="team-match-card__meta">
        <li>
          <TeamCalendarIcon />
          <span>{dateLabel}</span>
        </li>
        {formatLabel ? <li className="team-match-card__format">{formatLabel}</li> : null}
        {venue ? (
          <li>
            <TeamPinIcon />
            <span>{venue}</span>
          </li>
        ) : null}
      </ul>
      {message ? <p className="team-match-card__message">{message}</p> : null}
      {children ? <div className="team-match-card__actions">{children}</div> : null}
    </article>
  );
}
