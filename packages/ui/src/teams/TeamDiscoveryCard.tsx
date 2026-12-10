import { TeamPeopleIcon, TeamPinIcon, TeamSwordsIcon } from "./TeamCardIcons.js";
import { TeamBadge, TeamBanner } from "./TeamMedia.js";

export interface TeamDiscoveryCardProps {
  readonly id: string;
  readonly name: string;
  readonly badgeUrl?: string | null;
  readonly bannerUrl?: string | null;
  readonly city?: string | null;
  readonly houma?: string | null;
  readonly motto?: string | null;
  readonly playerCount: number;
  readonly challengeHref?: string | null;
}

export function TeamDiscoveryCard({
  id,
  name,
  badgeUrl,
  bannerUrl,
  city,
  houma,
  motto,
  playerCount,
  challengeHref,
}: TeamDiscoveryCardProps) {
  const teamHref = `/teams/${encodeURIComponent(id)}`;
  return (
    <article className="team-discovery-card-pro">
      <TeamBanner name={name} src={bannerUrl} className="team-discovery-banner" />
      <div className="team-discovery-content">
        <div className="team-discovery-top">
          <TeamBadge name={name} src={badgeUrl} className="team-discovery-badge" />
          <span className="team-discovery-visibility">Public team</span>
        </div>
        <h3>
          <a className="team-discovery-link" href={teamHref}>
            {name}
          </a>
        </h3>
        <ul className="team-discovery-places">
          {city ? (
            <li>
              <TeamPinIcon />
              <span>{city}</span>
            </li>
          ) : null}
          {houma ? (
            <li>
              <TeamPeopleIcon />
              <span>{houma}</span>
            </li>
          ) : null}
        </ul>
        <p className="team-discovery-motto">{motto || "Ready for the next challenge."}</p>
        <p className="team-discovery-meta">
          <TeamPeopleIcon />
          <span>
            <b>{playerCount}</b> {playerCount === 1 ? "player" : "players"}
          </span>
        </p>
        <div className="team-discovery-actions">
          <a data-light-action="view" href={teamHref}>
            View team
          </a>
          {challengeHref ? (
            <a className="primary" data-light-action="challenge" href={challengeHref}>
              <TeamSwordsIcon />
              Challenge
            </a>
          ) : null}
        </div>
      </div>
    </article>
  );
}
