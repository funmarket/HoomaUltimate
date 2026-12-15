import { useEffect, useRef, useState, type FormEvent, type InvalidEvent } from "react";
import { TEAM_POSITION_ROLES, skillLevelSchema } from "@hooma/contracts";
import { Link, useLocation } from "react-router-dom";
import { UserAvatar } from "@hooma/ui/media";
import {
  PROFILE_IDENTITIES,
  type ProfileIdentity,
  type ProfileResponse,
} from "@hooma/contracts/profile";
import {
  resolveCanonicalUserPhotoUrl,
  useHoomaFrontend,
  type createProfileApi,
} from "@hooma/frontend/profile";
import { formatPassportLabel } from "./PassportHeader";
import { DriverRegistrationVisibility } from "./DriverRegistrationPreferences";
import { ProfileDrivePanel } from "./ProfileDrivePanel";
import { AthleteIdentityCard } from "./AthleteIdentityCard";
import { PitchOwnerProfileSection } from "./PitchOwnerProfileSection";
import {
  ProfileIcon,
  ProfileIdentityLabel,
  ProfileInterests,
  ProfilePortrait,
  ProfileStadiumHeading,
} from "./ProfileArtwork";

const BIO_MAX_LENGTH = 280;

const SKILL_LEVELS = skillLevelSchema.options;
type SkillLevel = NonNullable<ProfileResponse["player"]>["skillLevel"];
type TeamPosition = (typeof TEAM_POSITION_ROLES)[number];

export function ProfileEditor({
  profile,
  profileApi,
  onCommit,
  onCancel,
  onAvatarSyncNeeded,
}: {
  profile: ProfileResponse;
  profileApi: ReturnType<typeof createProfileApi>;
  onCommit: (profile: ProfileResponse) => Promise<void>;
  onCancel: () => void;
  onAvatarSyncNeeded: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const { hash } = useLocation();
  const [displayName, setDisplayName] = useState(profile.presentation.displayName);
  const [username, setUsername] = useState(profile.presentation.username);
  const [photoUrl, setPhotoUrl] = useState(profile.presentation.photoUrl ?? "");
  const [bio, setBio] = useState(profile.presentation.bio ?? "");
  const [identities, setIdentities] = useState<ProfileIdentity[]>([...profile.identities]);
  const [skillLevel, setSkillLevel] = useState<SkillLevel | "">(profile.player?.skillLevel ?? "");
  const [preferredPositions, setPreferredPositions] = useState<TeamPosition[]>(
    profile.player ? [...profile.player.preferredPositions] : [],
  );
  const [selectedAvatar, setSelectedAvatar] = useState<File | null>(null);
  const [localAvatarPreview, setLocalAvatarPreview] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [photoSyncPending, setPhotoSyncPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const nameFields = useRef<HTMLDetailsElement>(null);
  const avatarSrc = resolveCanonicalUserPhotoUrl(photoUrl || null, transport.baseUrl);

  useEffect(() => {
    if (!selectedAvatar) {
      setLocalAvatarPreview(null);
      return;
    }
    const preview = URL.createObjectURL(selectedAvatar);
    setLocalAvatarPreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [selectedAvatar]);

  useEffect(() => {
    if (!hash) {
      heading.current?.focus();
      return;
    }

    if (hash === "#profile-name" && nameFields.current) nameFields.current.open = true;
    const destination = document.getElementById(hash.slice(1));
    destination?.scrollIntoView({ block: "center" });
    destination?.focus({ preventScroll: true });
  }, [hash]);

  function toggleIdentity(identity: ProfileIdentity, selected: boolean) {
    setIdentities((current) =>
      selected
        ? [...new Set([...current, identity])]
        : current.filter((value) => value !== identity),
    );
  }

  function togglePosition(position: TeamPosition, selected: boolean) {
    setPreferredPositions((current) => {
      if (!selected) return current.filter((value) => value !== position);
      if (current.includes(position) || current.length >= 5) return current;
      return [...current, position];
    });
  }

  async function uploadAvatar() {
    if (uploadingAvatar || saving) return;
    const file = fileInput.current?.files?.[0];
    if (!photoSyncPending && !file) {
      setError("Choose a profile photo to upload.");
      return;
    }

    setUploadingAvatar(true);
    setError("");
    setStatus("");
    let uploaded = photoSyncPending;

    try {
      if (!uploaded && file) {
        await profileApi.uploadAvatar(file);
        uploaded = true;
        onAvatarSyncNeeded();
        if (fileInput.current) fileInput.current.value = "";
        setSelectedAvatar(null);
      }
      const updated = await profileApi.mine();
      setPhotoUrl(updated.presentation.photoUrl ?? "");
      setPhotoSyncPending(false);
      await onCommit(updated);
      setStatus("Profile photo uploaded.");
    } catch (reason) {
      setPhotoSyncPending(uploaded);
      setError(
        uploaded
          ? "Your photo was saved. Refresh the uploaded photo before saving other edits."
          : reason instanceof Error
            ? reason.message
            : "Unable to upload profile photo",
      );
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploadingAvatar || saving || photoSyncPending) return;
    if (selectedAvatar) {
      setError("Upload or clear the selected photo before saving profile changes.");
      return;
    }
    const isPlayer = identities.includes("PLAYER");
    if (isPlayer && !skillLevel) {
      setError("Choose a football skill level before saving the Player identity.");
      return;
    }

    setSaving(true);
    setError("");
    setStatus("");
    try {
      const updated = await profileApi.updateMine({
        displayName: displayName.trim(),
        username: username.trim(),
        photoUrl: photoUrl.trim() || null,
        bio: bio.trim() || null,
        identities,
        player: isPlayer && skillLevel ? { skillLevel, preferredPositions } : null,
      });
      setDisplayName(updated.presentation.displayName);
      setUsername(updated.presentation.username);
      setPhotoUrl(updated.presentation.photoUrl ?? "");
      setBio(updated.presentation.bio ?? "");
      setIdentities([...updated.identities]);
      setSkillLevel(updated.player?.skillLevel ?? "");
      setPreferredPositions(updated.player ? [...updated.player.preferredPositions] : []);
      await onCommit(updated);
      setStatus("HOOMA Passport updated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update profile");
    } finally {
      setSaving(false);
    }
  }

  function revealInvalidSection(event: InvalidEvent<HTMLFormElement>) {
    const field = event.target;
    if (!(field instanceof HTMLElement)) return;
    const sections = Array.from(field.closest("form")?.querySelectorAll("details") ?? []);
    let expanded = false;
    for (const section of sections) {
      if (section.contains(field) && !section.open) {
        section.open = true;
        expanded = true;
      }
    }
    if (expanded) requestAnimationFrame(() => field.focus());
  }

  return (
    <form className="profile-edit-form" onSubmit={save} onInvalidCapture={revealInvalidSection}>
      <ProfileStadiumHeading
        title={
          <h1 ref={heading} tabIndex={-1}>
            Edit Profile
          </h1>
        }
        back={
          <button
            className="profile-heading-back"
            type="button"
            onClick={onCancel}
            aria-label="Back to My Profile"
          >
            <ProfileIcon name="back" />
          </button>
        }
      >
        Make it yours. Show your game, your passions, your ride.
      </ProfileStadiumHeading>
      <fieldset className="profile-edit-fields" disabled={saving || uploadingAvatar}>
        <ProfilePortrait
          avatar={
            <>
              <div className="profile-home-identity__portrait">
                <UserAvatar src={localAvatarPreview ?? avatarSrc} displayName={displayName} />
              </div>
              <input
                className="profile-edit-file-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                ref={fileInput}
                aria-label="Choose a profile photo (JPEG, PNG or WebP; maximum 5 MiB)"
                onChange={(event) => {
                  setSelectedAvatar(event.target.files?.[0] ?? null);
                  setPhotoSyncPending(false);
                  setError("");
                }}
              />
              <button
                id="profile-photo"
                className="profile-portrait-camera"
                type="button"
                aria-label="Change photo"
                onClick={() => fileInput.current?.click()}
              >
                <ProfileIcon name="camera" />
              </button>
            </>
          }
        >
          <div className="profile-portrait__name">
            <h2>{displayName || profile.presentation.displayName}</h2>
            <button
              type="button"
              aria-label="Edit name and username"
              onClick={() => {
                if (nameFields.current) nameFields.current.open = true;
                document.getElementById("profile-name")?.focus();
              }}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              >
                <path d="m4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4" />
              </svg>
            </button>
          </div>
          <p className="profile-portrait__handle">@{username || profile.presentation.username}</p>
          <ProfileInterests identities={identities} />
        </ProfilePortrait>
        {selectedAvatar || photoSyncPending ? (
          <div className="profile-edit-photo__pending">
            <span className="muted">
              {photoSyncPending
                ? "Your photo is uploaded. Refresh it here before saving other changes."
                : "This local preview is not uploaded yet. Upload it before saving profile changes."}
            </span>
            <div className="profile-edit-photo__actions">
              <button
                className="hooma-outline-control profile-upload-button"
                type="button"
                disabled={uploadingAvatar || saving}
                onClick={() => void uploadAvatar()}
              >
                {uploadingAvatar
                  ? "Uploading…"
                  : photoSyncPending
                    ? "Refresh photo"
                    : "Upload photo"}
              </button>
              {selectedAvatar ? (
                <button
                  className="profile-photo-remove"
                  type="button"
                  disabled={uploadingAvatar || saving}
                  onClick={() => {
                    setSelectedAvatar(null);
                    if (fileInput.current) fileInput.current.value = "";
                  }}
                >
                  Clear selection
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <section className="profile-edit-panel">
          <header className="profile-panel-heading">
            <ProfileIcon name="profile" />
            <div>
              <h2>About You</h2>
              <p>Your identity, interests, and story on HOOMA.</p>
            </div>
          </header>
          <div className="profile-edit-bio">
            <label htmlFor="profile-bio">Bio</label>
            <textarea
              id="profile-bio"
              aria-describedby="profile-bio-count"
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              rows={2}
              maxLength={BIO_MAX_LENGTH}
            />
            <small id="profile-bio-count">
              {bio.length} / {BIO_MAX_LENGTH}
            </small>
          </div>
          <details className="profile-edit-optional" ref={nameFields}>
            <summary>Name, username and photo settings</summary>
            <div className="profile-edit-basic-grid">
              <label>
                Display name
                <input
                  id="profile-name"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  minLength={2}
                  maxLength={120}
                  required
                />
              </label>
              <label>
                Username
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  minLength={3}
                  maxLength={64}
                  pattern="[A-Za-z0-9_.\-]+"
                  required
                  autoCapitalize="none"
                />
              </label>
            </div>
            <label>
              External profile photo URL
              <input
                type="url"
                value={photoUrl.startsWith("/") ? "" : photoUrl}
                onChange={(event) => setPhotoUrl(event.target.value)}
                placeholder="https://…"
              />
            </label>
            {photoUrl ? (
              <button
                className="profile-photo-remove"
                type="button"
                onClick={() => {
                  setPhotoUrl("");
                  setSelectedAvatar(null);
                  if (fileInput.current) fileInput.current.value = "";
                }}
              >
                Remove photo
              </button>
            ) : null}
            <p className="muted profile-edit-photo-note">
              Photo uploads are saved immediately and remain saved if you cancel other edits.
            </p>
          </details>
        </section>

        <section className="profile-edit-panel">
          <header className="profile-panel-heading">
            <ProfileIcon name="identity" />
            <div>
              <h2>HOOMA Identities</h2>
              <p>Choose what best describes you. You can select multiple.</p>
            </div>
          </header>
          <fieldset className="profile-identity-fieldset">
            <legend className="visually-hidden">Select your HOOMA identities</legend>
            <div className="profile-identity-chips">
              {PROFILE_IDENTITIES.map((identity) => {
                const selected = identities.includes(identity);
                return (
                  <label key={identity} data-selected={selected}>
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={(event) => toggleIdentity(identity, event.target.checked)}
                    />
                    <ProfileIdentityLabel identity={identity} selected={selected} />
                  </label>
                );
              })}
            </div>
          </fieldset>
        </section>

        {identities.includes("PLAYER") ? (
          <section className="profile-edit-panel profile-edit-panel--football">
            <header className="profile-panel-heading">
              <ProfileIcon name="PLAYER" />
              <div>
                <h2>Football</h2>
                <p>Your role on (and off) the pitch.</p>
              </div>
            </header>
            <div className="profile-football-controls">
              <label className="profile-football-field">
                Skill level
                <select
                  value={skillLevel}
                  onChange={(event) => setSkillLevel(event.target.value as SkillLevel | "")}
                  required
                >
                  <option value="">Choose skill level</option>
                  {SKILL_LEVELS.map((level) => (
                    <option value={level} key={level}>
                      {formatPassportLabel(level)}
                    </option>
                  ))}
                </select>
              </label>
              <details className="profile-football-field">
                <summary>
                  Preferred positions{" "}
                  <strong>{preferredPositions.join(" · ") || "Choose positions"}</strong>
                </summary>
                <div className="profile-position-options">
                  {TEAM_POSITION_ROLES.map((position) => (
                    <label key={position}>
                      <input
                        type="checkbox"
                        checked={preferredPositions.includes(position)}
                        disabled={
                          !preferredPositions.includes(position) && preferredPositions.length >= 5
                        }
                        onChange={(event) => togglePosition(position, event.target.checked)}
                      />
                      {position}
                    </label>
                  ))}
                </div>
              </details>
            </div>
          </section>
        ) : null}
        <Link to="/gamers?view=gaming" className="profile-gamer-link">
          <ProfileIcon name="GAMER" />
          <div>
            <strong>Gamer Profile</strong>
            <span>Manage your game handles, visibility, and challenges.</span>
          </div>
          <ProfileIcon name="arrow" />
        </Link>
      </fieldset>
      {profile.identities.includes("ATHLETE") ? (
        <AthleteIdentityCard presentation={profile.presentation} />
      ) : null}
      <ProfileDrivePanel editing>
        <DriverRegistrationVisibility api={profileApi} />
      </ProfileDrivePanel>
      <PitchOwnerProfileSection />
      {status ? (
        <p className="success" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="profile-actions profile-edit-actions">
        <button
          className="hooma-outline-control"
          type="button"
          onClick={onCancel}
          disabled={saving || uploadingAvatar}
        >
          Cancel
        </button>
        <button
          className="hooma-outline-control hooma-outline-control--primary"
          type="submit"
          disabled={saving || uploadingAvatar || photoSyncPending || Boolean(selectedAvatar)}
        >
          <span aria-hidden="true">✓</span> {saving ? "Saving…" : "Save Profile"}
        </button>
      </div>
    </form>
  );
}
