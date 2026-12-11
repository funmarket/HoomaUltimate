import type { ReactNode } from "react";
import { TeamPeopleIcon, TeamPinIcon } from "./TeamCardIcons.js";
import { TeamBadge, TeamBanner } from "./TeamMedia.js";

export interface TeamManagementHeaderProps {
  readonly eyebrow: string;
  readonly title: string;
  readonly name: string;
  readonly badgeUrl?: string | null;
  readonly bannerUrl?: string | null;
  readonly city?: string | null;
  readonly houma?: string | null;
  readonly profileHref: string;
  readonly children?: ReactNode;
}

/** Banner-backed Team header for Team management surfaces (phone first). */
export function TeamManagementHeader({
  eyebrow,
  title,
  name,
  badgeUrl,
  bannerUrl,
  city,
  houma,
  profileHref,
  children,
}: TeamManagementHeaderProps) {
  return (
    <header className="team-manage-header">
      <TeamBanner name={name} src={bannerUrl} className="team-manage-header__banner" />
      <div className="team-manage-header__content">
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <div className="team-manage-header__team">
          <TeamBadge name={name} src={badgeUrl} className="team-manage-header__badge" />
          <div className="team-manage-header__identity">
            <strong>{name}</strong>
            {city || houma ? (
              <ul>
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
            ) : null}
          </div>
        </div>
        {children}
        <a className="team-manage-header__profile" href={profileHref}>
          Open public Team profile
        </a>
      </div>
    </header>
  );
}
