import { UserAvatar } from "@hooma/ui";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
  const [moreOpen, setMoreOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const moreId = useId();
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
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="user-card-sheet__content">
        <div className="user-card-sheet__rail" aria-hidden="true">
          <span>HOOMA · PLAYER PROFILE</span>
          <b>///</b>
          <i />
        </div>
        <div className="user-card-sheet__portrait">
          <div className="user-card-sheet__avatar" aria-hidden="true">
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

        <header className="user-card-sheet__identity">
          <p className="user-card-sheet__eyebrow">HOOMA ID</p>
          <h2 id={titleId}>{identity.displayName}</h2>
          <p className="user-card-sheet__handle">@{username}</p>
        </header>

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
                  className="hooma-outline-control"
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

        {children}

        <div className="user-card-sheet__signal" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>

        <div className="user-card-sheet__actions">
          <UserWhistlePanel username={username} recipientName={identity.displayName} compact />
          <Link className="hooma-outline-control" to={profileHref} onClick={onClose}>
            View Full Profile
          </Link>
          {action ? (
            <button
              type="button"
              className="hooma-outline-control"
              aria-expanded={moreOpen}
              aria-controls={moreId}
              onClick={() => setMoreOpen(!moreOpen)}
            >
              More
            </button>
          ) : null}
        </div>
        {action ? (
          <div id={moreId} hidden={!moreOpen}>
            <button type="button" className="hooma-outline-control" onClick={action.run}>
              {action.label}
            </button>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
