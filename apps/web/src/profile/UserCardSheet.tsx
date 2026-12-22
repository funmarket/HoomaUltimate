import { useHoomaTranslation } from "@hooma/ui/i18n";
import { UserAvatar } from "@hooma/ui/media";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  createProfileApi,
  resolveCanonicalUserPhotoUrl,
  useDismissibleLayer,
  useHoomaFrontend,
  type CanonicalPublicProfile,
} from "@hooma/frontend/profile";
import { formatPassportLabel, PassportBadges } from "./PassportHeader";
import { UserWhistlePanel } from "./UserWhistlePanel";
import "./user-card.css";

export function UserCardSheet({
  presentation,
  onClose,
  children,
  actions = [],
  openWhistle = false,
}: {
  presentation: CanonicalPublicProfile["presentation"];
  onClose: () => void;
  children?: ReactNode;
  openWhistle?: boolean;
  /** Intention-dependent actions for this person; the first is the primary button. */
  actions?: { label: string; run: () => void }[] | undefined;
}) {
  const { t, language } = useHoomaTranslation("common");
  const [action, ...moreActions] = actions;
  const { transport } = useHoomaFrontend();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const [profile, setProfile] = useState<CanonicalPublicProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const username = presentation.username;
  const profileHref = `/profile/${encodeURIComponent(username)}`;
  const identity = profile?.presentation ?? presentation;
  const photo = resolveCanonicalUserPhotoUrl(identity.photoUrl, transport.baseUrl);

  useDismissibleLayer(onClose);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    let current = true;
    setProfile(null);
    setFailed(false);
    void profileApi.publicByUsername(username).then(
      (result) => {
        if (current) setProfile(result);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [profileApi, username]);

  return (
    <dialog
      ref={dialogRef}
      className="user-card"
      aria-label={`${identity.displayName} User Card`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <article className="user-card__panel">
        <div className="user-card__rail" aria-hidden="true">
          <span>HOOMA USER CARD</span>
          <i />
        </div>

        <div className="user-card__portrait">
          <div className="user-card__avatar" aria-hidden="true">
            <UserAvatar src={photo} displayName={identity.displayName} />
          </div>
          <button
            type="button"
            className="user-card__close"
            aria-label="Close User Card"
            onClick={onClose}
          >
            ×
          </button>
          {profile?.player ? (
            <span
              className="user-card__rating"
              aria-label={`Overall rating ${profile.player.overallRating}`}
            >
              <small>OVR</small>
              <strong>{profile.player.overallRating}</strong>
            </span>
          ) : null}
        </div>

        <div className="user-card__body">
          <h2 className="user-card__name">{identity.displayName}</h2>
          <p className="user-card__username">@{identity.username}</p>
          {profile ? <PassportBadges identities={profile.identities} /> : null}
          {identity.bio ? <p className="user-card__bio">{identity.bio}</p> : null}
          {profile?.player || profile?.playGamesOrganized != null || profile?.playAttendance ? (
            <dl className="user-card__stats">
              {profile.player ? (
                <>
                  <div>
                    <dt>Rating</dt>
                    <dd>{profile.player.overallRating}</dd>
                  </div>
                  <div>
                    <dt>Positions</dt>
                    <dd>{profile.player.preferredPositions.join(" · ") || "—"}</dd>
                  </div>
                  <div>
                    <dt>Skill level</dt>
                    <dd>{formatPassportLabel(profile.player.skillLevel)}</dd>
                  </div>
                </>
              ) : null}
              {profile.playGamesOrganized != null ? (
                <div>
                  <dt>{t("playGamesOrganized")}</dt>
                  <dd>
                    <bdi>{new Intl.NumberFormat(language).format(profile.playGamesOrganized)}</bdi>
                  </dd>
                </div>
              ) : null}
              {profile.playAttendance ? (
                <>
                  <div>
                    <dt>{t("playAttended")}</dt>
                    <dd>
                      <bdi>
                        {new Intl.NumberFormat(language).format(profile.playAttendance.attended)}
                      </bdi>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("playNoShows")}</dt>
                    <dd>
                      <bdi>
                        {new Intl.NumberFormat(language).format(profile.playAttendance.noShows)}
                      </bdi>
                    </dd>
                  </div>
                </>
              ) : null}
            </dl>
          ) : null}
          {profile?.teams.length ? (
            <ul className="user-card__teams" aria-label="Public Team memberships">
              {profile.teams.map((team) => (
                <li key={team.id}>
                  <Link
                    className="user-card__team"
                    to={`/teams/${encodeURIComponent(team.id)}`}
                    onClick={onClose}
                  >
                    <span className="user-card__crest" aria-hidden="true">
                      {team.badgeUrl ? (
                        <img src={team.badgeUrl} alt="" loading="lazy" />
                      ) : (
                        team.name.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    {team.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {failed ? (
            <p className="user-card__note" role="status">
              Additional profile details are unavailable.
            </p>
          ) : null}
        </div>

        {children}

        <div className="user-card__actions">
          <UserWhistlePanel
            username={username}
            recipientName={identity.displayName}
            compact
            initiallyOpen={openWhistle}
            triggerClassName="user-card__whistle"
          />
          {action ? (
            <button type="button" className="user-card__primary" onClick={action.run}>
              {action.label}
            </button>
          ) : (
            <Link className="user-card__primary" to={profileHref} onClick={onClose}>
              View Full Profile
            </Link>
          )}
        </div>
        {moreActions.length ? (
          <div className="user-card__more-actions">
            {moreActions.map((more) => (
              <button
                type="button"
                className="user-card__primary"
                onClick={more.run}
                key={more.label}
              >
                {more.label}
              </button>
            ))}
          </div>
        ) : null}
        {action ? (
          <p className="user-card__profile-link">
            <Link to={profileHref} onClick={onClose}>
              View Full Profile
            </Link>
          </p>
        ) : null}
      </article>
    </dialog>
  );
}
