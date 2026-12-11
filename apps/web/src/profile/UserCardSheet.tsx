import { UserAvatar } from "@hooma/ui";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  createProfileApi,
  resolveCanonicalUserPhotoUrl,
  useDismissibleLayer,
  useHoomaFrontend,
  type CanonicalPublicProfile,
} from "@hooma/frontend";
import { formatPassportLabel, PassportBadges } from "./PassportHeader";
import { UserWhistlePanel } from "./UserWhistlePanel";

export function UserCardSheet({
  presentation,
  onClose,
  children,
  action,
}: {
  presentation: CanonicalPublicProfile["presentation"];
  onClose: () => void;
  children?: ReactNode;
  action?: { label: string; run: () => void } | undefined;
}) {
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
      className="user-card-sheet"
      aria-label={`${identity.displayName} player card`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="gamers-page user-card-sheet__scope">
        <article className="gamer-challenger-card user-card-sheet__card">
          <div className="gamer-card-hud-rail" aria-hidden="true">
            <span>PLAYER PROFILE</span>
            <b>///</b>
            <i />
          </div>
          <div className="gamer-card-profile-content">
            <div className="gamer-card-portrait-panel">
              <div className="gamer-avatar" aria-hidden="true">
                <UserAvatar src={photo} displayName={identity.displayName} />
              </div>
              <button
                type="button"
                className="user-card-sheet__close"
                aria-label="Close User Card"
                onClick={onClose}
              >
                ×
              </button>
              {profile?.player ? (
                <span
                  className="user-card-sheet__rating"
                  aria-label={`Overall rating ${profile.player.overallRating}`}
                >
                  <small>OVR</small>
                  <strong>{profile.player.overallRating}</strong>
                </span>
              ) : null}
            </div>

            <div className="gamer-challenger-copy">
              <div className="gamer-challenger-heading">
                <span className="gamer-card-game-label">HOOMA PLAYER</span>
                <small>GLOBAL PROFILE</small>
              </div>
              <div className="gamer-card-handle-block">
                <span>PLAYER NAME</span>
                <p className="gamer-handle">{identity.displayName}</p>
              </div>
              <div className="gamer-card-identity-block">
                <span>HOOMA ID</span>
                <h3>{identity.displayName}</h3>
                <p className="muted">@{identity.username}</p>
              </div>

              {profile ? <PassportBadges identities={profile.identities} /> : null}
              {profile?.player ? (
                <dl className="user-card-sheet__stats">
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
                </dl>
              ) : null}
              {profile?.teams.length ? (
                <ul className="user-card-sheet__teams" aria-label="Public Team memberships">
                  {profile.teams.map((team) => (
                    <li key={team.id}>
                      <Link
                        className="user-card-sheet__team-link"
                        to={`/teams/${encodeURIComponent(team.id)}`}
                        onClick={onClose}
                      >
                        {team.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {failed ? (
                <p className="muted" role="status">
                  Additional profile details are unavailable.
                </p>
              ) : null}

              <div className="gamer-card-signal" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
              </div>
            </div>
          </div>

          {children}

          <div className="gamer-card-actions">
            <UserWhistlePanel
              username={username}
              recipientName={identity.displayName}
              compact
              triggerClassName="gamer-whistle-button"
            />
            {action ? (
              <button type="button" className="button gamer-challenge-button" onClick={action.run}>
                {action.label}
                <span aria-hidden="true">&gt;&gt;&gt;</span>
              </button>
            ) : (
              <Link className="button gamer-challenge-button" to={profileHref} onClick={onClose}>
                View Full Profile
                <span aria-hidden="true">&gt;&gt;&gt;</span>
              </Link>
            )}
          </div>
          {action ? (
            <p className="user-card-sheet__profile-link">
              <Link to={profileHref} onClick={onClose}>
                View Full Profile
              </Link>
            </p>
          ) : null}
        </article>
      </div>
    </dialog>
  );
}
