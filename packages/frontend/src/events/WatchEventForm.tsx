import { useState, type FormEvent } from "react";
import type { WatchEventDetailsInput, WatchEventKind } from "@hooma/contracts";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { MediaUploadField } from "@hooma/ui/media";
import type { PublicEvent } from "./api";

export type WatchEventFormValue = {
  placeId?: string;
  title: string;
  watch: WatchEventDetailsInput;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  capacity: number | null;
  posterFile: File | null;
  removePoster: boolean;
  teamOneLogoFile: File | null;
  removeTeamOneLogo: boolean;
  teamTwoLogoFile: File | null;
  removeTeamTwoLogo: boolean;
};

function localDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function WatchEventForm({
  places,
  initialEvent,
  initialKind = "MATCH",
  initialPlaceId = "",
  submitLabel,
  pending,
  lockPlace = false,
  onSubmit,
}: {
  readonly places: readonly PublicPlaceSummary[];
  readonly initialEvent?: PublicEvent | null;
  readonly initialKind?: WatchEventKind;
  readonly initialPlaceId?: string;
  readonly submitLabel: string;
  readonly pending: boolean;
  readonly lockPlace?: boolean;
  readonly onSubmit: (value: WatchEventFormValue) => Promise<void>;
}) {
  const initialWatch = initialEvent?.watchDetails;
  const [kind, setKind] = useState<WatchEventKind>(initialWatch?.kind ?? initialKind);
  const kindLocked = Boolean(initialEvent);
  const match = initialWatch?.kind === "MATCH" ? initialWatch : null;
  const cultural = initialWatch?.kind === "CULTURAL" ? initialWatch : null;
  const initialExternalPoster = cultural?.imageUrl?.startsWith("http") ? cultural.imageUrl : "";
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterUrl, setPosterUrl] = useState(initialExternalPoster);
  const [posterUrlChanged, setPosterUrlChanged] = useState(false);
  const [removePoster, setRemovePoster] = useState(false);
  const [teamOneLogoFile, setTeamOneLogoFile] = useState<File | null>(null);
  const [teamOneLogoUrl, setTeamOneLogoUrl] = useState(
    match?.teamOneLogoUrl?.startsWith("http") ? match.teamOneLogoUrl : "",
  );
  const [teamOneLogoChanged, setTeamOneLogoChanged] = useState(false);
  const [removeTeamOneLogo, setRemoveTeamOneLogo] = useState(false);
  const [teamTwoLogoFile, setTeamTwoLogoFile] = useState<File | null>(null);
  const [teamTwoLogoUrl, setTeamTwoLogoUrl] = useState(
    match?.teamTwoLogoUrl?.startsWith("http") ? match.teamTwoLogoUrl : "",
  );
  const [teamTwoLogoChanged, setTeamTwoLogoChanged] = useState(false);
  const [removeTeamTwoLogo, setRemoveTeamTwoLogo] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const optionalText = (name: string) => String(data.get(name) ?? "").trim() || null;
    const capacityValue = String(data.get("capacity") ?? "").trim();
    const watch: WatchEventDetailsInput =
      kind === "MATCH"
        ? {
            kind: "MATCH",
            teamOneName: String(data.get("teamOneName") ?? "").trim(),
            ...((teamOneLogoChanged && !teamOneLogoFile && !removeTeamOneLogo) ||
            (!initialEvent && !teamOneLogoFile)
              ? { teamOneLogoUrl: teamOneLogoUrl.trim() || null }
              : {}),
            teamTwoName: String(data.get("teamTwoName") ?? "").trim(),
            ...((teamTwoLogoChanged && !teamTwoLogoFile && !removeTeamTwoLogo) ||
            (!initialEvent && !teamTwoLogoFile)
              ? { teamTwoLogoUrl: teamTwoLogoUrl.trim() || null }
              : {}),
          }
        : {
            kind: "CULTURAL",
            culturalCategory: String(data.get("culturalCategory")) as
              "MUSIC" | "CONCERT" | "COMEDY" | "ART" | "SCREENING" | "FOOD" | "COMMUNITY" | "OTHER",
            ...(posterFile || removePoster
              ? {}
              : posterUrlChanged || !initialEvent
                ? { imageUrl: posterUrl.trim() || null }
                : {}),
          };
    const title =
      kind === "MATCH"
        ? `${watch.kind === "MATCH" ? watch.teamOneName : ""} vs ${watch.kind === "MATCH" ? watch.teamTwoName : ""}`
        : String(data.get("title") ?? "").trim();
    await onSubmit({
      ...(lockPlace ? {} : { placeId: String(data.get("placeId") ?? "") }),
      title,
      watch,
      description: optionalText("description"),
      startsAt: new Date(String(data.get("startsAt") ?? "")).toISOString(),
      endsAt: optionalText("endsAt")
        ? new Date(String(data.get("endsAt") ?? "")).toISOString()
        : null,
      capacity: capacityValue ? Number(capacityValue) : null,
      posterFile: kind === "CULTURAL" ? posterFile : null,
      removePoster: kind === "CULTURAL" && removePoster,
      teamOneLogoFile: kind === "MATCH" ? teamOneLogoFile : null,
      removeTeamOneLogo: kind === "MATCH" && removeTeamOneLogo,
      teamTwoLogoFile: kind === "MATCH" ? teamTwoLogoFile : null,
      removeTeamTwoLogo: kind === "MATCH" && removeTeamTwoLogo,
    });
  }

  return (
    <form className="hooma-form watch-event-form" onSubmit={(event) => void submit(event)}>
      <section className="hooma-form__section">
        <div className="hooma-form__section-heading">
          <span>01</span>
          <div>
            <h2>Watch type</h2>
            <p>Choose the experience supporters will discover on Watch.</p>
          </div>
        </div>
        <div className="watch-kind-selector" role="group" aria-label="Watch event type">
          <button
            type="button"
            className={
              kind === "MATCH"
                ? "watch-kind-selector__option is-active"
                : "watch-kind-selector__option"
            }
            aria-pressed={kind === "MATCH"}
            disabled={kindLocked}
            onClick={() => setKind("MATCH")}
          >
            Match
          </button>
          <button
            type="button"
            className={
              kind === "CULTURAL"
                ? "watch-kind-selector__option is-active"
                : "watch-kind-selector__option"
            }
            aria-pressed={kind === "CULTURAL"}
            disabled={kindLocked}
            onClick={() => setKind("CULTURAL")}
          >
            Cultural
          </button>
        </div>
        {kind === "CULTURAL" ? (
          <p className="muted">
            Cultural events can only be published by a verified owner of the selected Place.
          </p>
        ) : null}
      </section>

      {!lockPlace ? (
        <section className="hooma-form__section">
          <div className="hooma-form__section-heading">
            <span>02</span>
            <div>
              <h2>Place</h2>
              <p>Choose the approved Place hosting this Watch event.</p>
            </div>
          </div>
          <label className="hooma-field">
            <span>Place *</span>
            <select name="placeId" defaultValue={initialEvent?.placeId ?? initialPlaceId} required>
              <option value="">Select a Place</option>
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name} ·{" "}
                  {[place.houma, place.city].filter(Boolean).join(", ") || place.address}
                </option>
              ))}
            </select>
          </label>
        </section>
      ) : null}

      <section className="hooma-form__section">
        <div className="hooma-form__section-heading">
          <span>{lockPlace ? "02" : "03"}</span>
          <div>
            <h2>{kind === "MATCH" ? "Match" : "Cultural event"}</h2>
            <p>
              {kind === "MATCH"
                ? "Team names anchor the collector ticket. Logos stay clear on each side."
                : "Give the event a clear title, category and optional poster image."}
            </p>
          </div>
        </div>
        {kind === "MATCH" ? (
          <div className="watch-match-form">
            <div className="watch-team-form">
              <label className="hooma-field">
                <span>Team 1 *</span>
                <input name="teamOneName" defaultValue={match?.teamOneName ?? ""} required />
              </label>
              <MediaUploadField
                label="Team 1 logo"
                helpText="Upload a logo or use an external image URL. Maximum 5 MiB."
                uploadLabel="Upload Team 1 logo"
                replaceLabel="Replace Team 1 logo"
                deleteLabel="Remove Team 1 logo"
                allowExternalUrl
                externalUrlLabel="Team 1 logo URL"
                externalUrlValue={teamOneLogoUrl}
                preview={
                  match?.teamOneLogoUrl && !removeTeamOneLogo && !teamOneLogoFile
                    ? { src: match.teamOneLogoUrl, alt: `${match.teamOneName} logo` }
                    : null
                }
                busy={pending}
                disabled={pending}
                onFileSelect={(file) => {
                  setTeamOneLogoFile(file);
                  setTeamOneLogoChanged(true);
                  setTeamOneLogoUrl("");
                  setRemoveTeamOneLogo(false);
                }}
                onReplaceFile={(file) => {
                  setTeamOneLogoFile(file);
                  setTeamOneLogoChanged(true);
                  setTeamOneLogoUrl("");
                  setRemoveTeamOneLogo(false);
                }}
                onExternalUrlChange={(url) => {
                  setTeamOneLogoUrl(url);
                  setTeamOneLogoChanged(true);
                  setTeamOneLogoFile(null);
                  setRemoveTeamOneLogo(false);
                }}
                onDelete={() => {
                  setTeamOneLogoUrl("");
                  setTeamOneLogoFile(null);
                  setTeamOneLogoChanged(true);
                  setRemoveTeamOneLogo(true);
                }}
              />
            </div>
            <div className="watch-match-form__versus">VS</div>
            <div className="watch-team-form">
              <label className="hooma-field">
                <span>Team 2 *</span>
                <input name="teamTwoName" defaultValue={match?.teamTwoName ?? ""} required />
              </label>
              <MediaUploadField
                label="Team 2 logo"
                helpText="Upload a logo or use an external image URL. Maximum 5 MiB."
                uploadLabel="Upload Team 2 logo"
                replaceLabel="Replace Team 2 logo"
                deleteLabel="Remove Team 2 logo"
                allowExternalUrl
                externalUrlLabel="Team 2 logo URL"
                externalUrlValue={teamTwoLogoUrl}
                preview={
                  match?.teamTwoLogoUrl && !removeTeamTwoLogo && !teamTwoLogoFile
                    ? { src: match.teamTwoLogoUrl, alt: `${match.teamTwoName} logo` }
                    : null
                }
                busy={pending}
                disabled={pending}
                onFileSelect={(file) => {
                  setTeamTwoLogoFile(file);
                  setTeamTwoLogoChanged(true);
                  setTeamTwoLogoUrl("");
                  setRemoveTeamTwoLogo(false);
                }}
                onReplaceFile={(file) => {
                  setTeamTwoLogoFile(file);
                  setTeamTwoLogoChanged(true);
                  setTeamTwoLogoUrl("");
                  setRemoveTeamTwoLogo(false);
                }}
                onExternalUrlChange={(url) => {
                  setTeamTwoLogoUrl(url);
                  setTeamTwoLogoChanged(true);
                  setTeamTwoLogoFile(null);
                  setRemoveTeamTwoLogo(false);
                }}
                onDelete={() => {
                  setTeamTwoLogoUrl("");
                  setTeamTwoLogoFile(null);
                  setTeamTwoLogoChanged(true);
                  setRemoveTeamTwoLogo(true);
                }}
              />
            </div>
          </div>
        ) : (
          <div className="watch-cultural-form">
            <label className="hooma-field">
              <span>Event title *</span>
              <input
                name="title"
                maxLength={220}
                defaultValue={initialEvent?.title ?? ""}
                required
              />
            </label>
            <div className="hooma-form__grid">
              <label className="hooma-field">
                <span>Category *</span>
                <select
                  name="culturalCategory"
                  defaultValue={cultural?.culturalCategory ?? "MUSIC"}
                  required
                >
                  <option value="MUSIC">Music</option>
                  <option value="CONCERT">Concert</option>
                  <option value="COMEDY">Comedy</option>
                  <option value="ART">Art</option>
                  <option value="SCREENING">Screening</option>
                  <option value="FOOD">Food</option>
                  <option value="COMMUNITY">Community</option>
                  <option value="OTHER">Other</option>
                </select>
              </label>
            </div>
            <MediaUploadField
              label="Event poster"
              helpText="Upload a poster or keep using an external image URL. Maximum 5 MiB."
              uploadLabel="Upload poster"
              replaceLabel="Replace poster"
              deleteLabel="Remove poster"
              allowExternalUrl
              externalUrlLabel="Poster image URL"
              externalUrlValue={posterUrl}
              preview={
                cultural?.imageUrl && !posterFile && !removePoster
                  ? {
                      src: cultural.imageUrl,
                      alt: `${initialEvent?.title ?? "Cultural event"} poster`,
                    }
                  : null
              }
              message={posterFile ? `Selected ${posterFile.name}` : undefined}
              disabled={pending}
              busy={pending}
              onFileSelect={(file) => {
                setPosterFile(file);
                if (file) {
                  setPosterUrl("");
                  setPosterUrlChanged(true);
                  setRemovePoster(false);
                }
              }}
              onReplaceFile={(file) => {
                setPosterFile(file);
                if (file) {
                  setPosterUrl("");
                  setPosterUrlChanged(true);
                  setRemovePoster(false);
                }
              }}
              onExternalUrlChange={(value) => {
                setPosterUrl(value);
                setPosterUrlChanged(true);
                setPosterFile(null);
                setRemovePoster(false);
              }}
              onDelete={() => {
                setPosterFile(null);
                setPosterUrl("");
                setPosterUrlChanged(true);
                setRemovePoster(true);
              }}
            />
          </div>
        )}
        <label className="hooma-field">
          <span>Event note</span>
          <textarea
            name="description"
            rows={4}
            defaultValue={initialEvent?.description ?? ""}
            placeholder={
              kind === "MATCH" ? "Optional match-night information" : "What should guests know?"
            }
          />
        </label>
      </section>

      <section className="hooma-form__section">
        <div className="hooma-form__section-heading">
          <span>{lockPlace ? "03" : "04"}</span>
          <div>
            <h2>When</h2>
            <p>Set the event time and optional capacity.</p>
          </div>
        </div>
        <div className="hooma-form__grid">
          <label className="hooma-field">
            <span>Starts *</span>
            <input
              name="startsAt"
              type="datetime-local"
              defaultValue={localDateTime(initialEvent?.startsAt)}
              required
            />
          </label>
          <label className="hooma-field">
            <span>Ends</span>
            <input
              name="endsAt"
              type="datetime-local"
              defaultValue={localDateTime(initialEvent?.endsAt)}
            />
          </label>
        </div>
        <label className="hooma-field">
          <span>Capacity</span>
          <input
            name="capacity"
            type="number"
            min="1"
            max="1000"
            defaultValue={initialEvent?.capacity ?? ""}
            placeholder="Unlimited"
          />
        </label>
      </section>

      <button
        className="hooma-outline-control hooma-action hooma-outline-control--primary"
        type="submit"
        disabled={pending}
      >
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
