import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PitchOwnerProfile } from "@hooma/contracts/pitch";
import {
  createPitchOwnerProfileApi,
  createProfileApi,
  useHoomaFrontend,
} from "@hooma/frontend/profile";
import "./pitch-owner-profile.css";

/** Profile presents canonical venue records; the existing Pitch editor owns their writes. */
export function PitchOwnerProfileSection({ username }: { readonly username?: string }) {
  const { transport } = useHoomaFrontend();
  const pitchApi = useMemo(() => createPitchOwnerProfileApi(transport), [transport]);
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const [page, setPage] = useState<PitchOwnerProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [visible, setVisible] = useState<boolean | null>(null);
  const [visibilityError, setVisibilityError] = useState("");
  const [visibilityBusy, setVisibilityBusy] = useState(false);
  const [status, setStatus] = useState("");
  const mounted = useRef(false);

  const load = useCallback(
    async (after?: string) => {
      setLoading(true);
      setError("");
      try {
        const result = username
          ? await pitchApi.publicByUsername(username, after)
          : await pitchApi.mine(after);
        if (mounted.current)
          setPage((current) => ({
            ...result,
            places:
              after && current
                ? [
                    ...current.places,
                    ...result.places.filter(
                      (place) => !current.places.some((item) => item.id === place.id),
                    ),
                  ]
                : result.places,
          }));
      } catch (reason) {
        if (mounted.current)
          setError(reason instanceof Error ? reason.message : "Unable to load Pitch ownership");
      } finally {
        if (mounted.current) setLoading(false);
      }
    },
    [pitchApi, username],
  );

  const loadVisibility = useCallback(async () => {
    setVisibilityBusy(true);
    setVisibilityError("");
    try {
      const value = await profileApi.visibility();
      if (mounted.current) setVisible(value.showPitchOwnershipOnPublicProfile);
    } catch (reason) {
      if (mounted.current)
        setVisibilityError(
          reason instanceof Error ? reason.message : "Unable to load Pitch visibility",
        );
    } finally {
      if (mounted.current) setVisibilityBusy(false);
    }
  }, [profileApi]);

  useEffect(() => {
    mounted.current = true;
    void load();
    if (!username) void loadVisibility();
    return () => {
      mounted.current = false;
    };
  }, [load, loadVisibility, username]);

  async function saveVisibility(checked: boolean) {
    setVisibilityBusy(true);
    setVisibilityError("");
    setStatus("");
    try {
      const saved = await profileApi.updateVisibility({
        showPitchOwnershipOnPublicProfile: checked,
      });
      if (mounted.current) {
        setVisible(saved.showPitchOwnershipOnPublicProfile);
        setStatus("Pitch ownership visibility saved.");
      }
    } catch (reason) {
      if (mounted.current)
        setVisibilityError(
          reason instanceof Error ? reason.message : "Pitch visibility could not be saved",
        );
    } finally {
      if (mounted.current) setVisibilityBusy(false);
    }
  }

  if (username && !error && !page?.places.length) return null;

  const content = (
    <>
      {!username ? (
        <p className="muted">
          Business names, contact details and addresses come from your verified Pitches. Edit each
          location in Pitch.
        </p>
      ) : null}
      {page?.places.map((place) => (
        <article className="profile-pitch-venue" key={place.id}>
          <strong>
            <a href={`/pitch/${encodeURIComponent(place.id)}`}>{place.name}</a>
          </strong>
          <span className="profile-pitch-venue__status">Verified Pitch owner</span>
          <span>{place.address}</span>
          {place.phone ? <span>Phone: {place.phone}</span> : null}
          {place.email ? <span>Email: {place.email}</span> : null}
          {place.websiteUrl ? <span>Website: {place.websiteUrl}</span> : null}
          {!username ? (
            <a
              className="hooma-outline-control"
              href={`/pitch/edit?placeId=${encodeURIComponent(place.id)}`}
            >
              Edit business details
            </a>
          ) : null}
        </article>
      ))}
      {!username && page && !page.places.length ? (
        <p>
          No verified approved Pitches yet. <a href="/pitch">Find or add your Pitch</a> to request
          ownership verification.
        </p>
      ) : null}
      {loading ? <p role="status">Loading Pitches…</p> : null}
      {error ? (
        <div role="alert">
          <p className="error">{error}</p>
          <button
            type="button"
            className="hooma-outline-control"
            disabled={loading}
            onClick={() => void load(page?.nextCursor ?? undefined)}
          >
            Retry Pitch details
          </button>
        </div>
      ) : null}
      {page?.nextCursor && !error ? (
        <button
          type="button"
          className="hooma-outline-control"
          disabled={loading}
          onClick={() => void load(page.nextCursor ?? undefined)}
        >
          Show more Pitches
        </button>
      ) : null}
      {!username ? (
        <div className="profile-pitch-visibility">
          <label>
            <input
              type="checkbox"
              checked={visible ?? false}
              disabled={visible === null || visibilityBusy}
              onChange={(event) => void saveVisibility(event.target.checked)}
            />
            Show verified Pitch ownership on my public profile
          </label>
          <p className="muted">
            This shares your approved Pitch locations and their public business details. Ownership
            and management permissions are unchanged.
          </p>
          {visibilityError ? (
            <div role="alert">
              <p className="error">{visibilityError}</p>
              {visible === null ? (
                <button
                  type="button"
                  className="hooma-outline-control"
                  disabled={visibilityBusy}
                  onClick={() => void loadVisibility()}
                >
                  Retry Pitch visibility
                </button>
              ) : null}
            </div>
          ) : null}
          {status ? <p role="status">{status}</p> : null}
        </div>
      ) : null}
    </>
  );

  return username ? (
    <section className="panel profile-pitch-owner" aria-label="Pitch owner">
      <h2>Pitch Owner</h2>
      {content}
    </section>
  ) : (
    <details className="profile-edit-section profile-pitch-owner">
      <summary>
        <svg className="profile-edit-section__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 4h18v16H3zM12 4v16M3 9h4v6H3m18-6h-4v6h4" fill="none" />
        </svg>
        <span className="profile-edit-section__heading">
          <strong>Pitch Owner</strong>
          <small>Verified business and Pitch locations · Optional</small>
        </span>
      </summary>
      <div className="profile-edit-section__body">{content}</div>
    </details>
  );
}
