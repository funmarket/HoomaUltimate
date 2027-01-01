import { HoomaBackIcon } from "@hooma/ui/shell";
import type { AthletesSport, AthletesPublicDetail } from "@hooma/contracts/athletes";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useHoomaFrontend } from "../context";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { externalIdentityUrl } from "./identity-url-option";
import { sports, sportLabel } from "./sports";
import { squadErrorText, useAthletesText } from "./use-athletes-text";

export function AthletesCommunityForm({
  community,
  onSaved,
  onCancel,
}: {
  readonly community?: AthletesPublicDetail;
  readonly onSaved: (id: string) => void;
  readonly onCancel: () => void;
}) {
  const { api, protectedError } = useHoomaFrontend();
  const { t } = useAthletesText();
  // Editing lives inside the community route: Back closes the editor first.
  useDismissibleLayer(onCancel, Boolean(community));
  const [sport, setSport] = useState<AthletesSport>(community?.sport ?? "RUNNING");
  const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">(
    community?.visibility ?? "PUBLIC",
  );
  const [joinPolicy, setJoinPolicy] = useState<"OPEN" | "APPROVAL_REQUIRED">(
    community?.joinPolicy ?? "OPEN",
  );
  const [logoUrlMode, setLogoUrlMode] = useState<"none" | "external">(
    community?.logoUrl ? "external" : "none",
  );
  const [logoUrl, setLogoUrl] = useState(community?.logoUrl ?? "");
  const [bannerUrlMode, setBannerUrlMode] = useState<"none" | "external">(
    community?.bannerUrl ? "external" : "none",
  );
  const [bannerUrl, setBannerUrl] = useState(community?.bannerUrl ?? "");
  const [removeLogoManaged, setRemoveLogoManaged] = useState(false);
  const [removeBannerManaged, setRemoveBannerManaged] = useState(false);
  const savedId = useRef(community?.id);
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    const data = new FormData(event.currentTarget);
    setCreating(true);
    setError("");
    try {
      const files = (["logo", "banner"] as const).flatMap((slot) => {
        const file = data.get(slot + "File");
        const removing = slot === "logo" ? removeLogoManaged : removeBannerManaged;
        return file instanceof File && file.name && !removing ? [{ slot, file }] : [];
      });
      for (const { file } of files) {
        if (
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          !file.size ||
          file.size > 5 * 1024 * 1024
        ) {
          throw new Error("Choose a nonempty JPEG, PNG or WebP image up to 5 MiB.");
        }
      }
      const input = {
        name: String(data.get("name")).trim(),
        sport,
        description: String(data.get("description")).trim() || null,
        city: String(data.get("city")).trim() || null,
        houma: String(data.get("houma")).trim() || null,
        logoUrl: externalIdentityUrl(logoUrlMode, logoUrl),
        ...(files.some(({ slot }) => slot === "banner")
          ? {}
          : { bannerUrl: externalIdentityUrl(bannerUrlMode, bannerUrl) }),
        visibility,
        joinPolicy: visibility === "PRIVATE" ? "APPROVAL_REQUIRED" : joinPolicy,
      };
      const existingId = savedId.current;
      if (existingId) {
        const removeBannerForExternalUrl =
          !files.some(({ slot }) => slot === "banner") &&
          bannerUrlMode === "external" &&
          bannerUrl.trim().length > 0;
        if (removeLogoManaged) await api.athletes.removeIdentity(existingId, "logo");
        if (removeBannerManaged || removeBannerForExternalUrl) {
          await api.athletes.removeIdentity(existingId, "banner");
        }
      }
      const saved = existingId
        ? await api.athletes.update(existingId, input)
        : await api.athletes.create(input);
      savedId.current = saved.id;
      for (const { slot, file } of files) {
        await api.athletes.uploadIdentity(saved.id, slot, file);
      }
      if (mounted.current) onSaved(saved.id);
    } catch (reason) {
      if (mounted.current) {
        const fallback = t("saveSquadError");
        setError(squadErrorText(reason, fallback, protectedError));
      }
    } finally {
      submitting.current = false;
      if (mounted.current) setCreating(false);
    }
  }

  return (
    <div className="page athletes-page athletes-create-page" data-sport={sport}>
      <div className="hooma-lane--content">
        <button type="button" className="hooma-back-link" onClick={onCancel}>
          <HoomaBackIcon />
          Back
        </button>
      </div>
      <div className="hooma-lane--media">
        <section
          className="athletes-surface athletes-hero athletes-hero--create"
          data-sport={sport}
        >
          <span className="athletes-card__motif" aria-hidden="true" />
          <div className="athletes-hero__content">
            <span className="eyebrow">
              {community ? t("communitySettings") : t("createCommunity")}
            </span>
            <h1>
              {community ? `${t("editCommunity")} · ${community.name}` : t("createCommunity")}
            </h1>
            <p>{t("squadSportIntro")}</p>
          </div>
        </section>
      </div>
      {error ? (
        <div className="hooma-lane--content">
          <div className="error-box">{error}</div>
        </div>
      ) : null}
      <div className="hooma-lane--content">
        <form className="athletes-surface athletes-create-form" onSubmit={submit}>
          <fieldset className="athletes-sport-picker">
            <legend>Choose a sport</legend>
            <div
              className="athletes-sport-picker__grid"
              role="radiogroup"
              aria-label="Choose a sport"
            >
              {sports.map((option) => (
                <label
                  className={
                    sport === option.value
                      ? "athletes-sport-option is-selected"
                      : "athletes-sport-option"
                  }
                  data-sport={option.value}
                  key={option.value}
                >
                  <input
                    type="radio"
                    name="sportChoice"
                    value={option.value}
                    aria-label={option.label}
                    checked={sport === option.value}
                    onChange={() => setSport(option.value)}
                  />
                  <span className="athletes-sport-option__motif" aria-hidden="true" />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="athletes-form-grid">
            <label className="athletes-field">
              <span>{t("squadName")}</span>
              <input
                name="name"
                defaultValue={community?.name ?? ""}
                required
                minLength={2}
                maxLength={100}
                placeholder={t("squadName")}
              />
            </label>
            <label className="athletes-field">
              <span>City</span>
              <input
                name="city"
                defaultValue={community?.city ?? ""}
                maxLength={100}
                placeholder="City"
              />
            </label>
            <label className="athletes-field">
              <span>HOUMA / neighborhood</span>
              <input
                name="houma"
                defaultValue={community?.houma ?? ""}
                maxLength={100}
                placeholder="Area or neighborhood"
              />
            </label>
            <label className="athletes-field">
              <span>Logo external URL option</span>
              <select
                aria-label="Logo external URL option"
                value={logoUrlMode}
                onChange={(event) => setLogoUrlMode(event.target.value as "none" | "external")}
                disabled={creating}
              >
                <option value="none">No image URL</option>
                <option value="external">External URL</option>
              </select>
            </label>
            {logoUrlMode === "external" ? (
              <label className="athletes-field">
                <span>Logo URL</span>
                <input
                  name="logoUrl"
                  value={logoUrl}
                  onChange={(event) => setLogoUrl(event.target.value)}
                  type="url"
                  maxLength={2000}
                  placeholder="https://…"
                />
              </label>
            ) : null}
            <label className="athletes-field athletes-span-2">
              <span>Banner external URL option</span>
              <select
                aria-label="Banner external URL option"
                value={bannerUrlMode}
                onChange={(event) => setBannerUrlMode(event.target.value as "none" | "external")}
                disabled={creating}
              >
                <option value="none">No image URL</option>
                <option value="external">External URL</option>
              </select>
            </label>
            {bannerUrlMode === "external" ? (
              <label className="athletes-field athletes-span-2">
                <span>Banner image URL</span>
                <input
                  name="bannerUrl"
                  value={bannerUrl}
                  onChange={(event) => setBannerUrl(event.target.value)}
                  type="url"
                  maxLength={2000}
                  placeholder="https://…"
                />
              </label>
            ) : null}
            <label className="athletes-field">
              <span>Upload logo (JPEG, PNG or WebP; max 5 MiB)</span>
              <input
                name="logoFile"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={creating || removeLogoManaged}
              />
            </label>
            {community ? (
              <label className="athletes-field athletes-field-checkbox">
                <input
                  type="checkbox"
                  checked={removeLogoManaged}
                  onChange={(event) => setRemoveLogoManaged(event.target.checked)}
                  disabled={creating}
                />
                <span>Remove the managed logo</span>
              </label>
            ) : null}
            <label className="athletes-field athletes-span-2">
              <span>Upload banner (JPEG, PNG or WebP; max 5 MiB)</span>
              <input
                name="bannerFile"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={creating || removeBannerManaged}
              />
            </label>
            {community ? (
              <label className="athletes-field athletes-field-checkbox athletes-span-2">
                <input
                  type="checkbox"
                  checked={removeBannerManaged}
                  onChange={(event) => setRemoveBannerManaged(event.target.checked)}
                  disabled={creating}
                />
                <span>Remove the managed banner</span>
              </label>
            ) : null}
            <label className="athletes-field athletes-span-2">
              <span>Description</span>
              <textarea
                name="description"
                defaultValue={community?.description ?? ""}
                maxLength={600}
                rows={4}
                placeholder={t("squadDescription")}
              />
            </label>
          </div>

          <fieldset className="athletes-choice-grid">
            <legend>Discovery and joining</legend>
            <label
              className={
                visibility === "PUBLIC"
                  ? "athletes-choice-option is-selected"
                  : "athletes-choice-option"
              }
            >
              <input
                type="radio"
                name="visibility"
                aria-label="Public"
                checked={visibility === "PUBLIC"}
                onChange={() => setVisibility("PUBLIC")}
              />
              <span>
                <strong>Public</strong>
                <small>{t("squadPublicDescription")}</small>
              </span>
            </label>
            <label
              className={
                visibility === "PRIVATE"
                  ? "athletes-choice-option is-selected"
                  : "athletes-choice-option"
              }
            >
              <input
                type="radio"
                name="visibility"
                aria-label="Private"
                checked={visibility === "PRIVATE"}
                onChange={() => {
                  setVisibility("PRIVATE");
                  setJoinPolicy("APPROVAL_REQUIRED");
                }}
              />
              <span>
                <strong>Private</strong>
                <small>Discovery stays privacy-safe and joining requires approval.</small>
              </span>
            </label>
            <label
              className={
                joinPolicy === "OPEN" && visibility === "PUBLIC"
                  ? "athletes-choice-option is-selected"
                  : "athletes-choice-option"
              }
            >
              <input
                type="radio"
                name="joinPolicy"
                aria-label="Open join"
                checked={joinPolicy === "OPEN" && visibility === "PUBLIC"}
                disabled={visibility === "PRIVATE"}
                onChange={() => setJoinPolicy("OPEN")}
              />
              <span>
                <strong>Open join</strong>
                <small>Authenticated users can join immediately.</small>
              </span>
            </label>
            <label
              className={
                joinPolicy === "APPROVAL_REQUIRED"
                  ? "athletes-choice-option is-selected"
                  : "athletes-choice-option"
              }
            >
              <input
                type="radio"
                name="joinPolicy"
                aria-label="Approval required"
                checked={joinPolicy === "APPROVAL_REQUIRED"}
                onChange={() => setJoinPolicy("APPROVAL_REQUIRED")}
              />
              <span>
                <strong>Approval required</strong>
                <small>Founders or moderators review requests.</small>
              </span>
            </label>
          </fieldset>
          <div className="athletes-form-actions">
            <button
              type="button"
              className="button secondary athletes-action athletes-action--secondary"
              onClick={onCancel}
            >
              Cancel
            </button>
            <button className="button athletes-action athletes-action--primary" disabled={creating}>
              <span className="athletes-action__icon" aria-hidden="true">
                +
              </span>
              {creating
                ? t("savingSquad")
                : community
                  ? t("saveSquadChanges")
                  : t("createCommunity")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
