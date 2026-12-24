import { shouldHandleClientNavigation } from "../navigation/client-navigation.js";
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
  /** Photos of the first active players (no names); the rest show as "+N". */
  readonly memberPreview?: readonly { readonly photoUrl?: string | null }[];
  readonly challengeHref?: string | null;
  /** Opens the challenge inside the app; without it the link loads the page. */
  readonly onChallenge?: (href: string) => void;
  readonly labels?: {
    readonly visibility: string;
    readonly defaultMotto: string;
    readonly playerCountLabel: string;
    readonly view: string;
    readonly challenge: string;
  };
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
  memberPreview = [],
  challengeHref,
  onChallenge,
  labels,
}: TeamDiscoveryCardProps) {
  const teamHref = `/teams/${encodeURIComponent(id)}`;
  return (
    <article className="team-discovery-card-pro">
      <TeamBanner name={name} src={bannerUrl} className="team-discovery-banner" />
      <div className="team-discovery-content">
        <div className="team-discovery-top">
          <TeamBadge name={name} src={badgeUrl} className="team-discovery-badge" />
          <span className="team-discovery-visibility">{labels?.visibility ?? "Public team"}</span>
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
        <p className="team-discovery-motto">
          {motto || (labels?.defaultMotto ?? "Ready for the next challenge.")}
        </p>
        <p className="team-discovery-meta">
          <TeamPeopleIcon />
          <span>
            <b>{playerCount}</b>{" "}
            {labels?.playerCountLabel ?? (playerCount === 1 ? "player" : "players")}
          </span>
          {memberPreview.length ? (
            <span className="team-discovery-stack" aria-hidden="true">
              {memberPreview.map((member, index) =>
                member.photoUrl ? (
                  <img key={index} src={member.photoUrl} alt="" loading="lazy" />
                ) : (
                  <i key={index} />
                ),
              )}
              {playerCount > memberPreview.length ? (
                <b>+{playerCount - memberPreview.length}</b>
              ) : null}
            </span>
          ) : null}
        </p>
        <div className="team-discovery-actions">
          <a data-light-action="view" href={teamHref}>
            {labels?.view ?? "View team"}
          </a>
          {challengeHref ? (
            <a
              className="primary"
              data-light-action="challenge"
              href={challengeHref}
              onClick={(event) => {
                if (!onChallenge || !shouldHandleClientNavigation(event)) return;
                event.preventDefault();
                onChallenge(challengeHref);
              }}
            >
              <TeamSwordsIcon />
              {labels?.challenge ?? "Challenge"}
            </a>
          ) : null}
        </div>
      </div>
    </article>
  );
}
