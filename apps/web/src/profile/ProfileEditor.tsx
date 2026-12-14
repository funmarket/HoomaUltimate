import { useEffect, useRef, useState, type FormEvent, type InvalidEvent } from "react";
import { TEAM_POSITION_ROLES, skillLevelSchema } from "@hooma/contracts";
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
import { formatPassportLabel, PassportBadges, passportIdentityLabel } from "./PassportHeader";

const SKILL_LEVELS = skillLevelSchema.options;
type SkillLevel = NonNullable<ProfileResponse["player"]>["skillLevel"];
type TeamPosition = (typeof TEAM_POSITION_ROLES)[number];

type ProfileSectionIconName = "profile" | "identities" | "football" | "gamer";

function ProfileSectionIcon({ name }: { name: ProfileSectionIconName }) {
  return (
    <svg className="profile-edit-section__icon" viewBox="0 0 24 24" aria-hidden="true">
      {name === "profile" ? (
        <>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M4.5 20c.5-4.1 3.2-6.2 7.5-6.2s7 2.1 7.5 6.2" />
        </>
      ) : name === "identities" ? (
        <>
          <path d="m12 3 7 3v5c0 4.5-2.9 8-7 10-4.1-2-7-5.5-7-10V6l7-3Z" />
          <path d="m9 12 2 2 4-4" />
        </>
      ) : name === "football" ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m12 7 3 2-1 3h-4L9 9l3-2Zm-8 5 5-1m8 0 5 1m-13 2 1 5m6-5-1 5m-8-8 4 5m8-5-4 5" />
        </>
      ) : (
        <>
          <path d="M7 8h10a4 4 0 0 1 3.9 3.2l1 4.6a2 2 0 0 1-3.3 1.9L16 15H8l-2.6 2.7a2 2 0 0 1-3.3-1.9l1-4.6A4 4 0 0 1 7 8Z" />
          <path d="M7 10v4m-2-2h4m7-.5h.01M18 13.5h.01" />
        </>
      )}
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg className="profile-edit-camera-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7.5h3l1.5-2h7l1.5 2h3a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-16A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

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
    heading.current?.focus();
  }, []);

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
      <header className="profile-edit-heading profile-field-stage">
        <h1 ref={heading} tabIndex={-1}>
          Edit Profile
        </h1>
        <p className="profile-kicker">YOUR SPORTING IDENTITY</p>
        <p className="muted">Shape your profile and choose what others can see.</p>
      </header>
      <fieldset className="profile-edit-fields" disabled={saving || uploadingAvatar}>
        <details className="profile-edit-section" open>
          <summary>
            <ProfileSectionIcon name="profile" />
            <span className="profile-edit-section__heading">
              <strong>Profile basics</strong>
              <small>Name, username, photo and bio</small>
            </span>
          </summary>
          <div className="profile-edit-section__body">
            <div className="profile-edit-basic-grid">
              <label>
                Display name
                <input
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
                  pattern="[A-Za-z0-9_.-]+"
                  required
                  autoCapitalize="none"
                />
              </label>
            </div>
            <div className="profile-edit-photo">
              <div
                className="profile-edit-photo__preview"
                role="img"
                aria-label="Profile photo preview"
              >
                <UserAvatar src={localAvatarPreview ?? avatarSrc} displayName={displayName} />
              </div>
              <div className="profile-edit-photo__controls">
                <span className="profile-edit-photo__label">Profile photo</span>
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
                  className="hooma-outline-control profile-photo-change"
                  type="button"
                  disabled={saving || uploadingAvatar}
                  onClick={() => fileInput.current?.click()}
                >
                  <CameraIcon />
                  Change photo
                </button>
                {photoUrl ? (
                  <button
                    className="profile-photo-remove"
                    type="button"
                    disabled={saving || uploadingAvatar}
                    onClick={() => {
                      setPhotoUrl("");
                      setSelectedAvatar(null);
                      if (fileInput.current) fileInput.current.value = "";
                    }}
                  >
                    Remove photo
                  </button>
                ) : null}
              </div>
            </div>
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
            <p className="muted profile-edit-photo-note">
              Photo uploads are saved immediately and remain saved if you cancel other profile
              edits.
            </p>
            <details className="profile-edit-photo-url">
              <summary>
                {photoUrl && !photoUrl.startsWith("/")
                  ? "Edit photo URL"
                  : "Use a photo URL instead"}
              </summary>
              <label>
                External profile photo URL
                <input
                  type="url"
                  value={photoUrl.startsWith("/") ? "" : photoUrl}
                  onChange={(event) => setPhotoUrl(event.target.value)}
                  placeholder="https://…"
                />
              </label>
            </details>
            <label>
              Bio
              <textarea
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                rows={3}
                maxLength={280}
              />
            </label>
          </div>
        </details>

        <details className="profile-edit-section" open>
          <summary>
            <ProfileSectionIcon name="identities" />
            <span className="profile-edit-section__heading">
              <strong>HOOMA identities</strong>
              <small>
                {identities.length
                  ? identities.map(passportIdentityLabel).join(" · ")
                  : "Choose your identities"}
              </small>
            </span>
          </summary>
          <div className="profile-edit-section__body">
            <p className="muted profile-edit-help">
              Choose any combination. With none selected, your Passport displays Ghost Rider; Ghost
              Rider is never stored as an identity.
            </p>
            <fieldset className="profile-identity-fieldset">
              <legend className="visually-hidden">Select your HOOMA identities</legend>
              <div className="profile-identity-options">
                {PROFILE_IDENTITIES.map((identity) => (
                  <label key={identity}>
                    <input
                      type="checkbox"
                      checked={identities.includes(identity)}
                      onChange={(event) => toggleIdentity(identity, event.target.checked)}
                    />
                    {passportIdentityLabel(identity)}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </details>

        {identities.includes("PLAYER") ? (
          <details className="profile-edit-section">
            <summary>
              <ProfileSectionIcon name="football" />
              <span className="profile-edit-section__heading">
                <strong>Football</strong>
                <small>
                  {[
                    skillLevel ? formatPassportLabel(skillLevel) : null,
                    preferredPositions.join(" · "),
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Player details"}
                </small>
              </span>
            </summary>
            <fieldset className="profile-player-fields profile-edit-section__body">
              <legend className="visually-hidden">Player details</legend>
              <label>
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
              <div>
                <strong>Preferred positions</strong>
                <p className="muted profile-edit-help">Choose up to five.</p>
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
              </div>
              {profile.player ? (
                <p className="muted">Current overall rating: {profile.player.overallRating}</p>
              ) : (
                <p className="muted">
                  Complete these canonical Player details to activate the Player identity.
                </p>
              )}
            </fieldset>
          </details>
        ) : null}

        {identities.includes("GAMER") ? (
          <div className="profile-gamer-note">
            <ProfileSectionIcon name="gamer" />
            <div>
              <strong>Gamer profile</strong>
              <span>Game handles and challenge visibility are managed in Gamers.</span>
              <a href="/gamers">Manage game profiles</a>
            </div>
          </div>
        ) : null}
      </fieldset>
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
          {saving ? "Saving…" : "Save profile"}
        </button>
      </div>
    </form>
  );
}
