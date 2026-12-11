import { useEffect, useState, type FormEvent } from "react";
import type {
  PageBannerAdminPlacement,
  PageBannerAdminSlide,
  PageBannerSlideMetadataInput,
  PlatformAdminApi,
} from "@hooma/frontend";
import type { PageBannerPlacementId } from "@hooma/contracts/page-banner";
import { Link } from "react-router-dom";
import { AdminIcon } from "./AdminIcons";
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

type LoadState = "loading" | "ready" | "error";

type EditorState = {
  readonly placementId: PageBannerPlacementId;
  readonly slideId: string | null;
  readonly file: File | null;
  readonly enabled: boolean;
  readonly isDecorative: boolean;
  readonly altText: string;
  readonly destinationKind: "INTERNAL" | "EXTERNAL";
  readonly destinationUrl: string;
};

function newEditor(placementId: PageBannerPlacementId): EditorState {
  return {
    placementId,
    slideId: null,
    file: null,
    enabled: true,
    isDecorative: false,
    altText: "",
    destinationKind: "INTERNAL",
    destinationUrl: "",
  };
}

function editorFromSlide(slide: PageBannerAdminSlide): EditorState {
  return {
    placementId: slide.placementId,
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
  return `${mode} · ${click} · ${slide.enabled ? "On" : "Off"}`;
}

export function pageBannerPlacementLabel(placementId: string): string {
  return placementLabels[placementId] ?? placementId;
}

function slideCountLabel(placement: PageBannerAdminPlacement): string {
  const count = placement.slides.length;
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
  }, [placementId]);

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
        await adminApi.pageBanners.upload(
          editor.placementId,
          editor.file,
          metadata,
          editor.slideId ?? undefined,
        );
        if (
          !editor.slideId &&
          editor.enabled &&
          placements.find((placement) => placement.id === editor.placementId)?.enabled === false
        ) {
          await adminApi.pageBanners.setEnabled(editor.placementId, true);
        }
      } else if (editor.slideId) {
        await adminApi.pageBanners.updateSlide(editor.placementId, editor.slideId, metadata);
      }
      await load();
      setEditor(null);
      setMessage(editor.slideId ? "PageBanner slide updated." : "PageBanner slide added.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save PageBanner slide");
    } finally {
      setSavingPlacement(null);
    }
  }

  async function reorder(placement: PageBannerAdminPlacement, index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= placement.slides.length) return;
    const slideIds = placement.slides.map((slide) => slide.id);
    [slideIds[index], slideIds[nextIndex]] = [slideIds[nextIndex]!, slideIds[index]!];
    setSavingPlacement(placement.id);
    setError("");
    try {
      const slides = await adminApi.pageBanners.reorder(placement.id, slideIds);
      setPlacements((current) =>
        current.map((item) => (item.id === placement.id ? { ...item, slides } : item)),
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
    return (
      <article className="page-banner-placement">
        <div className="page-banner-placement-heading">
          <div>
            <p className="muted">
              Top of the {pageBannerPlacementLabel(placement.id)} page · {placement.slides.length}/3
              stored slides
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
        <div className="page-banner-slide-list">
          {placement.slides.length ? (
            placement.slides.map((slide, index) => (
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
                    disabled={
                      index === placement.slides.length - 1 || savingPlacement === placement.id
                    }
                    aria-label={`Move slide ${index + 1} down`}
                  >
                    ↓
                  </button>
                  <button
                    className="admin-ghost-action"
                    type="button"
                    onClick={() => editSlide(slide)}
                  >
                    Edit
                  </button>
                  <button
                    className="admin-ghost-action"
                    type="button"
                    onClick={() => void toggleSlide(slide)}
                    disabled={savingPlacement === placement.id}
                  >
                    {slide.enabled ? "Disable" : "Enable"}
                  </button>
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
              No stored slides. Add the first banner when artwork is ready.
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
        {placement.slides.length < 3 ? (
          <button
            className="admin-primary-action"
            type="button"
            onClick={() => setEditor(newEditor(placement.id))}
          >
            Add slide
          </button>
        ) : null}
        {editor?.placementId === placement.id ? (
          <form className="page-banner-editor" onSubmit={(event) => void submitEditor(event)}>
            <div className="page-banner-editor-heading">
              <h4>{editor.slideId ? "Edit PageBanner slide" : "Add PageBanner slide"}</h4>
              <button className="admin-ghost-action" type="button" onClick={() => setEditor(null)}>
                Cancel
              </button>
            </div>
            <label>
              Artwork
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) =>
                  setEditor({ ...editor, file: event.target.files?.[0] ?? null })
                }
              />
            </label>
            <label className="page-banner-check">
              <input
                type="checkbox"
                checked={editor.enabled}
                onChange={(event) => setEditor({ ...editor, enabled: event.target.checked })}
              />{" "}
              Slide enabled
            </label>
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
                <small>{slideCountLabel(placement)}</small>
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
