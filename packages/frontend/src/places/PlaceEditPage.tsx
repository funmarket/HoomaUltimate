import { HoomaBackIcon } from "@hooma/ui/shell";
import { useEffect, useMemo, useState } from "react";
import type { ManagedPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "./api";
import { PlaceForm } from "./PlaceForm";
import { PlacePhotoManager } from "./PlacePhotoManager";

export function PlaceEditPage({ placeId }: { readonly placeId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const watchContext = new URLSearchParams(window.location.search).get("surface") === "watch";
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const [place, setPlace] = useState<ManagedPlaceSummary | null>(null);
  const [mediaImageLimit, setMediaImageLimit] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void api
      .manage(placeId)
      .then((managed) => {
        setPlace(managed);
        setMediaImageLimit(managed.mediaImageLimit);
      })
      .catch((reason) => setError(protectedError(reason, "Unable to open Place settings")));
  }, [api, placeId, protectedError]);

  async function save(input: Parameters<typeof api.update>[1]) {
    setPending(true);
    setError("");
    setNotice("");
    try {
      const updated = await api.update(placeId, input);
      setPlace(updated);
      setNotice("Place saved.");
    } catch (reason) {
      setError(protectedError(reason, "Unable to save Place"));
    } finally {
      setPending(false);
    }
  }

  async function deletePlace() {
    if (!place || deleting) return;
    if (
      !window.confirm(
        `Delete ${place.name}? It will disappear from active Places and Watch surfaces while historical records are preserved.`,
      )
    )
      return;
    setDeleting(true);
    setError("");
    try {
      await api.archive(placeId);
      window.location.href = "/places";
    } catch (reason) {
      setError(protectedError(reason, "Unable to delete Place"));
      setDeleting(false);
    }
  }

  if (!place)
    return error ? (
      <div className="hooma-lane--content">
        <p className="error">{error}</p>
      </div>
    ) : (
      <div className="hooma-lane--content">
        <p className="status">Loading Place settings…</p>
      </div>
    );

  return (
    <div className="hooma-lane--content">
      <section className="place-page place-form-page">
        <a
          className="hooma-back-link"
          href={
            place.moderationStatus === "APPROVED"
              ? `/places/${place.id}${watchContext ? "?surface=watch" : ""}`
              : "/watch"
          }
        >
          <HoomaBackIcon />
          {place.moderationStatus === "APPROVED" ? place.name : "Watch"}
        </a>
        <header className="place-page__header place-form-page__header">
          <div>
            <p className="eyebrow">PLACE SETTINGS</p>
            <h1>Edit Place</h1>
            <p>Update the same canonical Place shown across Watch and Places.</p>
          </div>
        </header>
        <PlaceForm
          metadataOnly
          initialPlace={place}
          submitLabel="Save Place"
          pending={pending}
          onSubmit={save}
        />
        {mediaImageLimit !== null ? (
          <PlacePhotoManager
            place={place}
            maxImages={mediaImageLimit}
            onChanged={async () => {
              const managed = await api.manage(placeId);
              setPlace(managed);
              setMediaImageLimit(managed.mediaImageLimit);
            }}
          />
        ) : null}
        {notice ? <p className="success">{notice}</p> : null}
        {error ? <p className="error">{error}</p> : null}
        <section className="entity-danger-zone place-danger-zone">
          <p className="eyebrow">PLACE MANAGEMENT</p>
          <h3>Delete Place</h3>
          <p>Remove this Place from active discovery while preserving historical records.</p>
          <button type="button" disabled={deleting || pending} onClick={() => void deletePlace()}>
            {deleting ? "Deleting…" : "Delete Place"}
          </button>
        </section>
      </section>
    </div>
  );
}
