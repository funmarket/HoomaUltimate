import { HoomaBackIcon } from "@hooma/ui/shell";
import { useProfileText } from "./use-profile-text";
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
import { formatFootballSkill } from "./PassportHeader";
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
  const { t } = useProfileText();
  const { transport } = useHoomaFrontend();
  const { hash } = useLocation();
  const [displayName, setDisplayName] = useState(profile.presentation.displayName);
  const [username, setUsername] = useState(profile.presentation.username);
  const [photoUrl, setPhotoUrl] = useState(profile.presentation.photoUrl ?? "");
  const [bio, setBio] = useState(profile.presentation.bio ?? "");
  const [identities, setIdentities] = useState<ProfileIdentity[]>([...profile.identities]);
  // Gamer stays offered only to members who were already gamers when the editor opened.
  const [isGamer] = useState(() => profile.identities.includes("GAMER"));
  const [refereeDirectoryOptIn, setRefereeDirectoryOptIn] = useState(
    profile.refereeDirectoryOptIn ?? false,
  );
  const [refereeDirectoryChanged, setRefereeDirectoryChanged] = useState(false);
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
    if (identity === "REFEREE" && !selected) setRefereeDirectoryOptIn(false);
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
      setError(t("chooseAProfilePhotoToUpload"));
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
      setStatus(t("profilePhotoUploaded"));
    } catch (reason) {
      setPhotoSyncPending(uploaded);
      setError(
        uploaded
          ? t("yourPhotoWasSavedRefreshTheUploadedPhotoBeforeSavingOtherEdits")
          : reason instanceof Error
            ? reason.message
            : t("unableToUploadProfilePhoto"),
      );
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploadingAvatar || saving || photoSyncPending) return;
    if (selectedAvatar) {
      setError(t("uploadOrClearTheSelectedPhotoBeforeSavingProfileChanges"));
      return;
    }
    const isPlayer = identities.includes("PLAYER");
    if (isPlayer && !skillLevel) {
      setError(t("chooseAFootballSkillLevelBeforeSavingThePlayerIdentity"));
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
        ...(refereeDirectoryChanged
          ? { refereeDirectoryOptIn: identities.includes("REFEREE") && refereeDirectoryOptIn }
          : {}),
        player: isPlayer && skillLevel ? { skillLevel, preferredPositions } : null,
      });
      setDisplayName(updated.presentation.displayName);
      setUsername(updated.presentation.username);
      setPhotoUrl(updated.presentation.photoUrl ?? "");
      setBio(updated.presentation.bio ?? "");
      setIdentities([...updated.identities]);
      setRefereeDirectoryOptIn(updated.refereeDirectoryOptIn ?? false);
      setRefereeDirectoryChanged(false);
      setSkillLevel(updated.player?.skillLevel ?? "");
      setPreferredPositions(updated.player ? [...updated.player.preferredPositions] : []);
      await onCommit(updated);
      setStatus(t("hoomaPassportUpdated"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("unableToUpdateProfile"));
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
            {t("editProfile")}
          </h1>
        }
        back={
          <button
            className="hooma-back-control"
            type="button"
            onClick={onCancel}
            aria-label={t("backToMyProfile")}
          >
            <HoomaBackIcon />
          </button>
        }
      >
        {t("makeItYoursShowYourGameYourPassionsYourRide")}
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
                aria-label={t("chooseAProfilePhotoJpegPngOrWebpMaximum5Mib")}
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
                aria-label={t("changePhoto")}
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
              aria-label={t("editNameAndUsername")}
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
                ? t("yourPhotoIsUploadedRefreshItHereBeforeSavingOtherChanges")
                : t("thisLocalPreviewIsNotUploadedYetUploadItBeforeSavingProfileCha")}
            </span>
            <div className="profile-edit-photo__actions">
              <button
                className="hooma-outline-control profile-upload-button"
                type="button"
                disabled={uploadingAvatar || saving}
                onClick={() => void uploadAvatar()}
              >
                {uploadingAvatar
                  ? t("uploading")
                  : photoSyncPending
                    ? t("refreshPhoto")
                    : t("uploadPhoto")}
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
                  {t("clearSelection")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <section className="profile-edit-panel">
          <header className="profile-panel-heading">
            <ProfileIcon name="profile" />
            <div>
              <h2>{t("aboutYou")}</h2>
              <p>{t("yourIdentityInterestsAndStoryOnHooma")}</p>
            </div>
          </header>
          <div className="profile-edit-bio">
            <label htmlFor="profile-bio">{t("bio")}</label>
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
            <summary>{t("nameUsernameAndPhotoSettings")}</summary>
            <div className="profile-edit-basic-grid">
              <label>
                {t("displayName")}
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
                {t("username")}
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
              {t("externalProfilePhotoUrl")}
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
                {t("removePhoto")}
              </button>
            ) : null}
            <p className="muted profile-edit-photo-note">
              {t("photoUploadsAreSavedImmediatelyAndRemainSavedIfYouCancelOtherE")}
            </p>
          </details>
        </section>

        <section className="profile-edit-panel">
          <header className="profile-panel-heading">
            <ProfileIcon name="identity" />
            <div>
              <h2>{t("hoomaIdentities")}</h2>
              <p>{t("chooseWhatBestDescribesYouYouCanSelectMultiple")}</p>
            </div>
          </header>
          <fieldset className="profile-identity-fieldset">
            <legend className="visually-hidden">{t("selectYourHoomaIdentities")}</legend>
            <div className="profile-identity-chips">
              {PROFILE_IDENTITIES.filter((identity) => identity !== "GAMER" || isGamer).map(
                (identity) => {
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
                },
              )}
            </div>
          </fieldset>
        </section>

        {identities.includes("REFEREE") ? (
          <section className="profile-edit-panel">
            <header className="profile-panel-heading">
              <ProfileIcon name="REFEREE" />
              <div>
                <h2>{t("refereeCard")}</h2>
                <p>{t("refereeDirectoryPrivacy")}</p>
              </div>
            </header>
            <label className="referee-directory-opt-in">
              <input
                type="checkbox"
                checked={refereeDirectoryOptIn}
                onChange={(event) => {
                  setRefereeDirectoryChanged(true);
                  setRefereeDirectoryOptIn(event.target.checked);
                }}
              />
              {t("refereeDirectoryOptIn")}
            </label>
          </section>
        ) : null}

        {identities.includes("PLAYER") ? (
          <section className="profile-edit-panel profile-edit-panel--football">
            <header className="profile-panel-heading">
              <ProfileIcon name="PLAYER" />
              <div>
                <h2>{t("football")}</h2>
                <p>{t("yourRoleOnAndOffThePitch")}</p>
              </div>
            </header>
            <div className="profile-football-controls">
              <label className="profile-football-field">
                {t("skillLevel")}
                <select
                  value={skillLevel}
                  onChange={(event) => setSkillLevel(event.target.value as SkillLevel | "")}
                  required
                >
                  <option value="">{t("chooseSkillLevel")}</option>
                  {SKILL_LEVELS.map((level) => (
                    <option value={level} key={level}>
                      {formatFootballSkill(level, t)}
                    </option>
                  ))}
                </select>
              </label>
              <details className="profile-football-field">
                <summary>
                  {t("preferredPositions")}{" "}
                  <strong>{preferredPositions.join(" · ") || t("choosePositions")}</strong>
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
        {isGamer ? (
          <Link to="/gamers?view=gaming" className="profile-gamer-link">
            <ProfileIcon name="GAMER" />
            <div>
              <strong>{t("gamerProfile")}</strong>
              <span>{t("manageYourGameHandlesVisibilityAndChallenges")}</span>
            </div>
            <ProfileIcon name="arrow" />
          </Link>
        ) : null}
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
          {t("cancel")}
        </button>
        <button
          className="hooma-outline-control hooma-outline-control--primary"
          type="submit"
          disabled={saving || uploadingAvatar || photoSyncPending || Boolean(selectedAvatar)}
        >
          <span aria-hidden="true">✓</span> {saving ? t("saving") : t("saveProfile")}
        </button>
      </div>
    </form>
  );
}
