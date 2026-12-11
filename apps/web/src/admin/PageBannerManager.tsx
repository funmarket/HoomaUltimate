import { useEffect, useRef, useState, type FormEvent } from "react";
import type {
  PageBannerAdminPlacement,
  PageBannerAdminSlide,
  PageBannerSlideMetadataInput,
  PlatformAdminApi,
} from "@hooma/frontend";
import {
  PAGE_BANNER_LOCALES,
  type PageBannerLocale,
  type PageBannerPlacementId,
} from "@hooma/contracts/page-banner";
import { Link } from "react-router-dom";
import { AdminIcon } from "./AdminIcons";
import { AdminSelect } from "./AdminSelect";
import { CONTROL_ROOM_LINK_STATE } from "./ControlRoomShell";
import { controlRoomPath } from "./controlRoomTools";
import "./page-banner-manager.css";

const placementLabels: Readonly<Record<string, string>> = {
  HOME_TOP: "Home",
  PLAY_TOP: "Play",
  WATCH_TOP: "Watch",
  HOOMA_TOP: "HOOMA",
  TEAMS_TOP: "Teams",
  PITCH_TOP: "Pitch",
  PLACES_TOP: "Places",
  REQUESTS_TOP: "Requests",
  GEAR_UP_TOP: "Gear Up",
  RIDE_TOP: "Ride",
  ATHLETES_TOP: "Athletes",
};

const localeLabels: Readonly<Record<PageBannerLocale, string>> = {
  en: "English",
  ar: "Arabic",
  fr: "French",
  it: "Italian",
  es: "Spanish",
  "pt-BR": "Portuguese (Brazil)",
  de: "German",
};

/** Which artwork set the Admin is working on: the current artwork (null) or one language. */
type ArtworkSet = PageBannerLocale | null;
/** AdminSelect's empty choice is the current (non-localized) artwork. */
const CURRENT_SET = "";

function setLabel(locale: ArtworkSet): string {
  return locale ? localeLabels[locale] : "Current artwork";
}

function slidesInSet(placement: PageBannerAdminPlacement, locale: ArtworkSet) {
  return placement.slides.filter((slide) => (slide.locale ?? null) === locale);
}

type LoadState = "loading" | "ready" | "error";

type EditorState = {
  readonly placementId: PageBannerPlacementId;
  readonly locale: ArtworkSet;
  readonly slideId: string | null;
  readonly file: File | null;
  readonly enabled: boolean;
  readonly isDecorative: boolean;
  readonly altText: string;
  readonly destinationKind: "INTERNAL" | "EXTERNAL";
  readonly destinationUrl: string;
};

function newEditor(placementId: PageBannerPlacementId, locale: ArtworkSet): EditorState {
  return {
    placementId,
    locale,
    slideId: null,
    file: null,
    // A language upload is always a private draft; only "Publish" makes the set live.
    enabled: locale === null,
    isDecorative: false,
    altText: "",
    destinationKind: "INTERNAL",
    destinationUrl: "",
  };
}

function editorFromSlide(slide: PageBannerAdminSlide): EditorState {
  return {
    placementId: slide.placementId,
    locale: slide.locale ?? null,
    slideId: slide.id,
    file: null,
    enabled: slide.enabled,
    isDecorative: slide.isDecorative,
    altText: slide.altText ?? "",
    destinationKind: slide.destinationKind ?? "INTERNAL",
    destinationUrl: slide.destinationUrl ?? "",
  };
}

function metadataFromEditor(editor: EditorState): PageBannerSlideMetadataInput {
  const destinationUrl = editor.destinationUrl.trim();
  return {
    enabled: editor.enabled,
    isDecorative: editor.isDecorative,
    altText: editor.isDecorative ? null : editor.altText.trim() || null,
    destination: destinationUrl ? { kind: editor.destinationKind, url: destinationUrl } : null,
  };
}

function slideSummary(slide: PageBannerAdminSlide): string {
  const mode = slide.isDecorative ? "Decorative" : "Informational";
  const click = slide.destinationUrl ? "Clickable" : "Not clickable";
  if (slide.locale) return `${mode} · ${click}`;
  return `${mode} · ${click} · ${slide.enabled ? "On" : "Off"}`;
}

export function pageBannerPlacementLabel(placementId: string): string {
  return placementLabels[placementId] ?? placementId;
}

function slideCountLabel(placement: PageBannerAdminPlacement): string {
  const count = slidesInSet(placement, null).length;
  return `${count}/3 slide${count === 1 ? "" : "s"}`;
}

/**
 * Banner Admin. Without a placement it lists compact placement cards; with one it shows only
 * that placement's existing controls. Both modes share one load and the same PageBanner API.
 */
export function PageBannerManager({
  adminApi,
  placementId = null,
}: {
  readonly adminApi: PlatformAdminApi;
  readonly placementId?: string | null;
}) {
  const [placements, setPlacements] = useState<readonly PageBannerAdminPlacement[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [savingPlacement, setSavingPlacement] = useState<string | null>(null);
  const [deletingSlide, setDeletingSlide] = useState<PageBannerAdminSlide | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [artworkSet, setArtworkSet] = useState<ArtworkSet>(null);
  const [preview, setPreview] = useState<{ readonly slideId: string; readonly url: string } | null>(
    null,
  );
  // Each preview request takes a ticket; a late response for an older ticket is discarded.
  const previewTicket = useRef(0);

  async function load() {
    setLoadState("loading");
    setError("");
    try {
      setPlacements(await adminApi.pageBanners.list());
      setLoadState("ready");
    } catch (cause) {
      setLoadState("error");
      setError(cause instanceof Error ? cause.message : "Unable to load PageBanner placements");
    }
  }

  useEffect(() => {
    void load();
  }, [adminApi]);

  // Opening another placement (or returning to the list) starts from a clean slate: an open
  // editor, a pending deletion or feedback never follows the admin to a different page's banner.
  useEffect(() => {
    setEditor(null);
    setDeletingSlide(null);
    setDeleteReason("");
    setMessage("");
    setError("");
    setArtworkSet(null);
  }, [placementId]);

  // Switching set or placement drops the private preview and invalidates any request in flight.
  useEffect(() => {
    previewTicket.current += 1;
    setPreview(null);
  }, [placementId, artworkSet]);

  // Private preview bytes live only in this tab as a blob URL, released when replaced.
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview.url) : undefined), [preview]);

  function chooseSet(locale: ArtworkSet) {
    setArtworkSet(locale);
    setEditor(null);
    setDeletingSlide(null);
    setDeleteReason("");
    setMessage("");
    setError("");
  }

  async function previewSlide(slide: PageBannerAdminSlide) {
    const ticket = ++previewTicket.current;
    setError("");
    const variant = slide.variants.some((item) => item.variant === "display")
      ? "display"
      : (slide.variants[0]?.variant ?? "display");
    try {
      const blob = await adminApi.pageBanners.previewImage(
        slide.placementId,
        slide.mediaId,
        variant,
      );
      if (ticket !== previewTicket.current) return;
      setPreview({ slideId: slide.id, url: URL.createObjectURL(blob) });
    } catch (cause) {
      if (ticket !== previewTicket.current) return;
      setError(cause instanceof Error ? cause.message : "Unable to load the private preview");
    }
  }

  async function publishSet(placement: PageBannerAdminPlacement, locale: PageBannerLocale) {
    if (savingPlacement) return;
    const published = slidesInSet(placement, locale).some((slide) => slide.enabled);
    setSavingPlacement(placement.id);
    setError("");
    setMessage("");
    try {
      const updated = await adminApi.pageBanners.publishSet(placement.id, locale, !published);
      setPlacements((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setMessage(
        published
          ? `${localeLabels[locale]} set unpublished. It is a private draft again.`
          : `${localeLabels[locale]} set published.${updated.languageBanners ? "" : " Visitors see it once Language banners is on."}`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to change the language set");
    } finally {
      setSavingPlacement(null);
    }
  }

  async function toggleLanguageBanners(placement: PageBannerAdminPlacement) {
    if (savingPlacement) return;
    setSavingPlacement(placement.id);
    setError("");
    setMessage("");
    try {
      const updated = await adminApi.pageBanners.setLanguageBanners(
        placement.id,
        !placement.languageBanners,
      );
      setPlacements((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setMessage(
        updated.languageBanners
          ? "Language banners on: visitors see their published language set, then English."
          : "Language banners off: visitors see the current artwork.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to change Language banners");
    } finally {
      setSavingPlacement(null);
    }
  }

  async function togglePlacement(placement: PageBannerAdminPlacement) {
    if (savingPlacement) return;
    setSavingPlacement(placement.id);
    setError("");
    setMessage("");
    try {
      const updated = await adminApi.pageBanners.setEnabled(placement.id, !placement.enabled);
      setPlacements((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setMessage(
        `${placementLabels[placement.id] ?? placement.id} placement ${updated.enabled ? "enabled" : "disabled"}.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to change PageBanner placement state",
      );
    } finally {
      setSavingPlacement(null);
    }
  }

  function editSlide(slide: PageBannerAdminSlide) {
    setEditor(editorFromSlide(slide));
    setMessage("");
    setError("");
  }

  async function submitEditor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const metadata = metadataFromEditor(editor);
    if (!metadata.isDecorative && !metadata.altText) {
      setError("Informational banners require alt text.");
      return;
    }
    if (!editor.slideId && !editor.file) {
      setError("Choose an image before adding a slide.");
      return;
    }
    if (editor.file && editor.file.size > 5 * 1024 * 1024) {
      setError("PageBanner images must be 5 MiB or smaller.");
      return;
    }
    setSavingPlacement(editor.placementId);
    setError("");
    setMessage("");
    try {
      if (editor.file) {
        // Uploading never changes the placement On/Off: that stays an explicit Admin choice.
        await adminApi.pageBanners.upload(
          editor.placementId,
          editor.file,
          editor.slideId ? metadata : { ...metadata, locale: editor.locale },
          editor.slideId ?? undefined,
        );
      } else if (editor.slideId) {
        await adminApi.pageBanners.updateSlide(editor.placementId, editor.slideId, metadata);
      }
      await load();
      setEditor(null);
      setMessage(
        editor.slideId
          ? "PageBanner slide updated."
          : editor.locale
            ? `${localeLabels[editor.locale]} slide saved as a private draft. Preview it, then publish the set.`
            : "PageBanner slide added.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save PageBanner slide");
    } finally {
      setSavingPlacement(null);
    }
  }

  async function reorder(placement: PageBannerAdminPlacement, index: number, direction: -1 | 1) {
    const set = slidesInSet(placement, artworkSet);
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= set.length) return;
    const slideIds = set.map((slide) => slide.id);
    [slideIds[index], slideIds[nextIndex]] = [slideIds[nextIndex]!, slideIds[index]!];
    setSavingPlacement(placement.id);
    setError("");
    try {
      const slides = await adminApi.pageBanners.reorder(placement.id, slideIds, artworkSet);
      const others = placement.slides.filter((slide) => (slide.locale ?? null) !== artworkSet);
      setPlacements((current) =>
        current.map((item) =>
          item.id === placement.id ? { ...item, slides: [...others, ...slides] } : item,
        ),
      );
      setMessage("PageBanner order updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to reorder PageBanner slides");
    } finally {
      setSavingPlacement(null);
    }
  }

  async function toggleSlide(slide: PageBannerAdminSlide) {
    setSavingPlacement(slide.placementId);
    setError("");
    try {
      await adminApi.pageBanners.updateSlide(slide.placementId, slide.id, {
        enabled: !slide.enabled,
        isDecorative: slide.isDecorative,
        altText: slide.altText,
        destination:
          slide.destinationUrl && slide.destinationKind
            ? { kind: slide.destinationKind, url: slide.destinationUrl }
            : null,
      });
      await load();
      setMessage(`Slide ${slide.enabled ? "disabled" : "enabled"}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to change slide state");
    } finally {
      setSavingPlacement(null);
    }
  }

  async function deleteSlide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const slide = deletingSlide;
    const reason = deleteReason.trim();
    if (!slide || !reason) return;
    setSavingPlacement(slide.placementId);
    setError("");
    try {
      await adminApi.pageBanners.deleteSlide(slide.placementId, slide.id, { reason });
      await load();
      if (editor?.slideId === slide.id) setEditor(null);
      setDeletingSlide(null);
      setDeleteReason("");
      setMessage("PageBanner slide removed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to remove PageBanner slide");
    } finally {
      setSavingPlacement(null);
    }
  }

  function renderPlacement(placement: PageBannerAdminPlacement) {
    const slides = slidesInSet(placement, artworkSet);
    const setPublished = artworkSet !== null && slides.some((slide) => slide.enabled);
    const englishPublished = slidesInSet(placement, "en").some((slide) => slide.enabled);
    return (
      <article className="page-banner-placement">
        <div className="page-banner-placement-heading">
          <div>
            <p className="muted">
              Top of the {pageBannerPlacementLabel(placement.id)} page ·{" "}
              {slidesInSet(placement, null).length}/3 current slides
            </p>
          </div>
          <button
            className={placement.enabled ? "admin-primary-action" : "admin-ghost-action"}
            type="button"
            aria-pressed={placement.enabled}
            disabled={savingPlacement === placement.id}
            onClick={() => void togglePlacement(placement)}
          >
            {placement.enabled ? "On" : "Off"}
          </button>
        </div>
        <div className="page-banner-language-mode">
          <div>
            <strong>Language banners</strong>
            <small>
              {placement.languageBanners
                ? "Visitors see their published language set, then published English, then no banner."
                : "Visitors see the current artwork. Language sets stay unseen until this is on."}
            </small>
          </div>
          <button
            className={placement.languageBanners ? "admin-primary-action" : "admin-ghost-action"}
            type="button"
            aria-pressed={placement.languageBanners}
            aria-label={`Language banners ${placement.languageBanners ? "on" : "off"}`}
            disabled={
              savingPlacement === placement.id || (!placement.languageBanners && !englishPublished)
            }
            title={
              !placement.languageBanners && !englishPublished
                ? "Publish the English set first: it is the fallback for every language."
                : undefined
            }
            onClick={() => void toggleLanguageBanners(placement)}
          >
            {placement.languageBanners ? "On" : "Off"}
          </button>
        </div>
        <div className="page-banner-set-picker">
          <AdminSelect
            label="Artwork set"
            placeholder="Current artwork"
            value={artworkSet ?? CURRENT_SET}
            options={PAGE_BANNER_LOCALES.map((locale) => {
              const set = slidesInSet(placement, locale);
              return {
                value: locale,
                label: localeLabels[locale],
                description: !set.length
                  ? "Empty"
                  : set.some((slide) => slide.enabled)
                    ? "Published"
                    : "Private draft",
              };
            })}
            onChange={(value) =>
              chooseSet(value === CURRENT_SET ? null : (value as PageBannerLocale))
            }
          />
        </div>
        {artworkSet ? (
          <div className="page-banner-set-status">
            <span className={`page-banner-state ${setPublished ? "page-banner-state-on" : ""}`}>
              {slides.length ? (setPublished ? "Published" : "Private draft") : "Empty"}
            </span>
            <small>
              {setPublished
                ? placement.languageBanners
                  ? `${setLabel(artworkSet)} visitors see this set.`
                  : "Published, but visitors see it only once Language banners is on."
                : "Only Admins can preview a private draft. The public keeps seeing today's banner."}
            </small>
            {slides.length ? (
              <button
                className={setPublished ? "admin-ghost-action" : "admin-primary-action"}
                type="button"
                disabled={savingPlacement === placement.id}
                onClick={() => void publishSet(placement, artworkSet)}
              >
                {setPublished
                  ? `Unpublish ${setLabel(artworkSet)}`
                  : `Publish ${setLabel(artworkSet)}`}
              </button>
            ) : null}
          </div>
        ) : null}
        {preview && slides.some((slide) => slide.id === preview.slideId) ? (
          <figure className="page-banner-preview">
            <img src={preview.url} alt="" />
            <figcaption>
              Private preview of {setLabel(artworkSet)} · slide{" "}
              {slides.findIndex((slide) => slide.id === preview.slideId) + 1}
            </figcaption>
          </figure>
        ) : null}
        <div className="page-banner-slide-list">
          {slides.length ? (
            slides.map((slide, index) => (
              <div className="page-banner-slide" key={slide.id}>
                <div>
                  <strong>Slide {index + 1}</strong>
                  <span>{slideSummary(slide)}</span>
                  {slide.destinationUrl ? (
                    <small>
                      {slide.destinationKind}: {slide.destinationUrl}
                    </small>
                  ) : null}
                </div>
                <div className="page-banner-slide-actions">
                  <button
                    className="admin-ghost-action"
                    type="button"
                    onClick={() => void reorder(placement, index, -1)}
                    disabled={index === 0 || savingPlacement === placement.id}
                    aria-label={`Move slide ${index + 1} up`}
                  >
                    ↑
                  </button>
                  <button
                    className="admin-ghost-action"
                    type="button"
                    onClick={() => void reorder(placement, index, 1)}
                    disabled={index === slides.length - 1 || savingPlacement === placement.id}
                    aria-label={`Move slide ${index + 1} down`}
                  >
                    ↓
                  </button>
                  <button
                    className="admin-ghost-action"
                    type="button"
                    onClick={() => void previewSlide(slide)}
                  >
                    Preview
                  </button>
                  <button
                    className="admin-ghost-action"
                    type="button"
                    onClick={() => editSlide(slide)}
                  >
                    Edit
                  </button>
                  {slide.locale ? null : (
                    <button
                      className="admin-ghost-action"
                      type="button"
                      onClick={() => void toggleSlide(slide)}
                      disabled={savingPlacement === placement.id}
                    >
                      {slide.enabled ? "Disable" : "Enable"}
                    </button>
                  )}
                  <button
                    className="admin-danger-action"
                    type="button"
                    onClick={() => {
                      setDeletingSlide(slide);
                      setDeleteReason("");
                    }}
                    disabled={savingPlacement === placement.id}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          ) : (
            <p className="admin-empty-state">
              {artworkSet
                ? `No ${setLabel(artworkSet)} slides yet. Uploads stay private until you publish the set.`
                : "No stored slides. Add the first banner when artwork is ready."}
            </p>
          )}
        </div>
        {deletingSlide?.placementId === placement.id ? (
          <form className="page-banner-delete-form" onSubmit={(event) => void deleteSlide(event)}>
            <label>
              Moderation reason
              <textarea
                value={deleteReason}
                maxLength={1000}
                required
                onChange={(event) => setDeleteReason(event.target.value)}
                aria-describedby="page-banner-delete-reason-help"
              />
            </label>
            <small id="page-banner-delete-reason-help">
              Required for the audit record. Maximum 1,000 characters.
            </small>
            <div className="page-banner-slide-actions">
              <button
                className="admin-ghost-action"
                type="button"
                onClick={() => {
                  setDeletingSlide(null);
                  setDeleteReason("");
                }}
                disabled={savingPlacement === placement.id}
              >
                Cancel
              </button>
              <button
                className="admin-danger-action"
                type="submit"
                disabled={savingPlacement === placement.id || !deleteReason.trim()}
              >
                Confirm deletion
              </button>
            </div>
          </form>
        ) : null}
        {slides.length < 3 && !setPublished ? (
          <button
            className="admin-primary-action"
            type="button"
            onClick={() => setEditor(newEditor(placement.id, artworkSet))}
          >
            Add slide
          </button>
        ) : null}
        {setPublished ? (
          <small className="muted">Unpublish this set to add or replace its artwork.</small>
        ) : null}
        {editor?.placementId === placement.id ? (
          <form className="page-banner-editor" onSubmit={(event) => void submitEditor(event)}>
            <div className="page-banner-editor-heading">
              <h4>
                {editor.slideId ? "Edit PageBanner slide" : "Add PageBanner slide"}
                {editor.locale ? ` · ${setLabel(editor.locale)}` : ""}
              </h4>
              <button className="admin-ghost-action" type="button" onClick={() => setEditor(null)}>
                Cancel
              </button>
            </div>
            <label>
              Artwork
              <input
                type="file"
                disabled={Boolean(editor.slideId) && setPublished}
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) =>
                  setEditor({ ...editor, file: event.target.files?.[0] ?? null })
                }
              />
            </label>
            {editor.locale ? (
              <small className="muted">
                Saved as a private draft. The set goes live only when you publish it.
              </small>
            ) : (
              <label className="page-banner-check">
                <input
                  type="checkbox"
                  checked={editor.enabled}
                  onChange={(event) => setEditor({ ...editor, enabled: event.target.checked })}
                />{" "}
                Slide enabled
              </label>
            )}
            <label className="page-banner-check">
              <input
                type="checkbox"
                checked={editor.isDecorative}
                onChange={(event) =>
                  setEditor({
                    ...editor,
                    isDecorative: event.target.checked,
                    altText: event.target.checked ? "" : editor.altText,
                  })
                }
              />{" "}
              Decorative artwork
            </label>
            <label>
              Alt text{!editor.isDecorative ? " (required)" : " (optional)"}
              <input
                value={editor.altText}
                disabled={editor.isDecorative}
                onChange={(event) => setEditor({ ...editor, altText: event.target.value })}
              />
            </label>
            <label>
              Destination URL (leave blank for non-clickable)
              <input
                value={editor.destinationUrl}
                placeholder="/places/... or https://example.com/..."
                onChange={(event) => setEditor({ ...editor, destinationUrl: event.target.value })}
              />
            </label>
            <label>
              Destination type
              <select
                value={editor.destinationKind}
                onChange={(event) =>
                  setEditor({
                    ...editor,
                    destinationKind: event.target.value as EditorState["destinationKind"],
                  })
                }
              >
                <option value="INTERNAL">Internal HOOMA</option>
                <option value="EXTERNAL">External HTTP(S)</option>
              </select>
            </label>
            <button
              className="admin-primary-action"
              type="submit"
              disabled={savingPlacement === placement.id}
            >
              {editor.slideId ? (editor.file ? "Replace artwork" : "Save slide") : "Add slide"}
            </button>
          </form>
        ) : null}
      </article>
    );
  }

  const selectedPlacement = placementId
    ? (placements.find((placement) => placement.id === placementId) ?? null)
    : null;

  return (
    <section className="admin-panel page-banner-manager" id="page-banners">
      {placementId ? null : (
        <p className="muted">
          Choose a page to manage its top banner. Turning a placement off keeps its stored slides.
        </p>
      )}
      {message ? (
        <p className="page-banner-feedback page-banner-success" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="page-banner-feedback page-banner-error" role="alert">
          {error}
        </p>
      ) : null}
      {loadState === "loading" ? <p className="muted">Loading PageBanner placements…</p> : null}
      {loadState === "error" ? (
        <button className="admin-ghost-action" type="button" onClick={() => void load()}>
          <AdminIcon name="retry" />
          Retry
        </button>
      ) : null}
      {loadState === "ready" && !placementId ? (
        <ul className="page-banner-placement-cards" aria-label="PageBanner placements">
          {placements.map((placement) => (
            <li key={placement.id}>
              <Link
                className="page-banner-placement-card"
                to={controlRoomPath(`banners/${placement.id}`)}
                state={CONTROL_ROOM_LINK_STATE}
              >
                <strong>{pageBannerPlacementLabel(placement.id)}</strong>
                <span
                  className={`page-banner-state ${placement.enabled ? "page-banner-state-on" : ""}`}
                >
                  {placement.enabled ? "On" : "Off"}
                </span>
                <small>
                  {slideCountLabel(placement)}
                  {placement.languageBanners ? " · Language banners" : ""}
                </small>
                <AdminIcon name="back" className="admin-icon page-banner-card-chevron" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {loadState === "ready" && placementId && selectedPlacement
        ? renderPlacement(selectedPlacement)
        : null}
      {loadState === "ready" && placementId && !selectedPlacement ? (
        <p className="admin-empty-state">This PageBanner placement does not exist.</p>
      ) : null}
    </section>
  );
}
