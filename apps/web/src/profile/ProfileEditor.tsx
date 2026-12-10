import { useEffect, useRef, useState, type FormEvent } from "react";
import { TEAM_POSITION_ROLES, skillLevelSchema } from "@hooma/contracts";
import {
  PROFILE_IDENTITIES,
  type ProfileIdentity,
  type ProfileResponse,
} from "@hooma/contracts/profile";
import type { createProfileApi } from "@hooma/frontend";
import { formatPassportLabel, PassportBadges, passportIdentityLabel } from "./PassportHeader";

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
  const [displayName, setDisplayName] = useState(profile.presentation.displayName);
  const [username, setUsername] = useState(profile.presentation.username);
  const [photoUrl, setPhotoUrl] = useState(profile.presentation.photoUrl ?? "");
  const [bio, setBio] = useState(profile.presentation.bio ?? "");
  const [identities, setIdentities] = useState<ProfileIdentity[]>([...profile.identities]);
  const [skillLevel, setSkillLevel] = useState<SkillLevel | "">(profile.player?.skillLevel ?? "");
  const [preferredPositions, setPreferredPositions] = useState<TeamPosition[]>(
    profile.player ? [...profile.player.preferredPositions] : [],
  );
  const [hasAvatarFile, setHasAvatarFile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [photoSyncPending, setPhotoSyncPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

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
        setHasAvatarFile(false);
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

  return (
    <form className="panel profile-edit-form" onSubmit={save}>
      <h1 ref={heading} tabIndex={-1}>
        Edit Profile
      </h1>
      <fieldset className="profile-edit-fields" disabled={saving || uploadingAvatar}>
        <fieldset className="profile-identity-fieldset">
          <legend>HOOMA identities</legend>
          <p className="muted">
            Select any combination. With nothing selected, your Passport displays Ghost Rider; Ghost
            Rider is never stored as an identity.
          </p>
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
          <PassportBadges identities={identities} />
        </fieldset>

        {identities.includes("PLAYER") ? (
          <fieldset className="profile-player-fields">
            <legend>Player details</legend>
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
              <p className="muted">Choose up to five.</p>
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
        ) : null}

        {identities.includes("GAMER") ? (
          <div className="profile-gamer-note">
            <strong>Gamer enabled</strong>
            <span>Manage game handles and challenge visibility in Gamers.</span>
            <a href="/gamers">Manage game profiles</a>
          </div>
        ) : null}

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
          HOOMA username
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
        {photoUrl.startsWith("/") ? (
          <div>
            <p>Uploaded profile photo</p>
            <button className="hooma-outline-control" type="button" onClick={() => setPhotoUrl("")}>
              Remove photo
            </button>
          </div>
        ) : (
          <label>
            Profile photo URL
            <input
              type="url"
              value={photoUrl}
              onChange={(event) => setPhotoUrl(event.target.value)}
              placeholder="https://…"
            />
          </label>
        )}
        <label>
          Upload profile photo (JPEG, PNG or WebP; max 5 MiB)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            ref={fileInput}
            onChange={(event) => setHasAvatarFile(Boolean(event.target.files?.length))}
          />
        </label>
        <button
          className="hooma-outline-control"
          type="button"
          disabled={uploadingAvatar || saving || (!hasAvatarFile && !photoSyncPending)}
          onClick={() => void uploadAvatar()}
        >
          {uploadingAvatar
            ? "Updating photo…"
            : photoSyncPending
              ? "Refresh uploaded photo"
              : "Upload photo"}
        </button>
        <p className="muted">
          Uploads are saved immediately. Other edits are saved with Save Passport.
        </p>
        <label>
          Bio
          <textarea
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            rows={4}
            maxLength={280}
          />
        </label>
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
      <div className="profile-actions">
        <button
          className="hooma-outline-control hooma-outline-control--primary"
          type="submit"
          disabled={saving || uploadingAvatar || photoSyncPending}
        >
          {saving ? "Saving…" : "Save Passport"}
        </button>
        <button
          className="hooma-outline-control"
          type="button"
          onClick={onCancel}
          disabled={saving || uploadingAvatar}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
