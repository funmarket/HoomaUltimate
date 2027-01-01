import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { canPopAppHistory } from "../navigation/back-history";
import {
  PLACE_OWNER_IMAGE_LIMIT,
  PLACE_FAN_PITCH_SUBMISSION_IMAGE_LIMIT,
  placeImageUrlSchema,
  type PlaceSubmissionOrigin,
} from "@hooma/contracts/places";
import { footballFormatLabel } from "@hooma/contracts";
import { countryCodeSchema } from "@hooma/contracts/countries";
import type { PitchListingDetailsDraft } from "./PitchListingDetailsFields";
import {
  completePitchListingDetails,
  emptyPitchListingDetails,
  PitchListingDetailsFields,
} from "./PitchListingDetailsFields";
import { pitchContactPhoneSchema, type PitchPlaceSuggestionResult } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { PlaceLocationFields, type PlaceLocationDraft } from "../places/PlaceLocationFields";
import { createPlacesApi } from "../places/api";
import { approvedPitchHref } from "../places/place-detail-navigation";
import { createPitchApi } from "./api";
import { usePitchText } from "./use-pitch-text";
import { detectedVenueLocation } from "../places/venue-timezone";
import { PlayFlowOpening } from "../events/PlayFlowOpening";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { prepareInterfaceOverlay, useHoomaTranslation } from "@hooma/ui/i18n";
import "../events/play-venue.css";
import "./pitch-add-flow.css";

type Photo = { file: File; index: number };
type PhotoDraft = { id: string } & ({ kind: "file"; file: File } | { kind: "link"; url: string });

const emptyLocation: PlaceLocationDraft = {
  address: "",
  latitude: "",
  longitude: "",
};

function optional(value: string): string | null {
  const trimmed = value.trim();
  return trimmed || null;
}

function duplicatePitchResult(
  result: PitchPlaceSuggestionResult,
  origin: PlaceSubmissionOrigin,
  t: ReturnType<typeof usePitchText>["t"],
) {
  const placeId = result.place.id;
  const activeApproved = result.status === "APPROVED" && !result.archivedAt;
  const existingHref = approvedPitchHref(result.place) ?? `/places/${encodeURIComponent(placeId)}`;

  return (
    <div className="hooma-lane--content">
      <section className="place-page">
        <div className="place-submitted panel">
          <p className="eyebrow">{t("existingPlaceFound")}</p>
          <h1>{t("noDuplicateCreated")}</h1>
          <p>{t("existingPlaceKept")}</p>
          {result.archivedAt ? (
            <p className="muted">{t("archivedPlaceNotice")}</p>
          ) : result.status === "PENDING" ? (
            <p className="muted">{t("pendingPlaceNotice")}</p>
          ) : null}
          <div className="place-detail-actions">
            {activeApproved ? (
              <a className="place-primary-link" href={existingHref}>
                {t("viewExistingPlace")}
              </a>
            ) : null}
            {activeApproved && origin === "OWNER" ? (
              <a href={`/pitch/manage?placeId=${encodeURIComponent(placeId)}`}>
                {t("continuePitchSetup")}
              </a>
            ) : null}
            {activeApproved && origin === "OWNER" ? (
              <a href={`${existingHref}?claim=1`}>{t("claimPlace")}</a>
            ) : null}
            <Link to="/pitch">{t("back")}</Link>
          </div>
        </div>
      </section>
    </div>
  );
}

export function PitchAddPage() {
  const { t, language } = usePitchText();
  const { ready, unavailable } = useHoomaTranslation("play");
  const { transport, protectedError } = useHoomaFrontend();
  const navigate = useNavigate();
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const [origin, setOrigin] = useState<PlaceSubmissionOrigin>("OWNER");
  const [step, setStep] = useState("origin");
  const [location, setLocation] = useState<PlaceLocationDraft>(emptyLocation);
  const [city, setCity] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [houma, setHouma] = useState("");
  const [name, setName] = useState("");
  const [details, setDetails] = useState<PitchListingDetailsDraft>(emptyPitchListingDetails);
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [photos, setPhotos] = useState<readonly PhotoDraft[]>([]);
  const [imageUrlDraft, setImageUrlDraft] = useState("");
  const [submissionResult, setSubmissionResult] = useState<PitchPlaceSuggestionResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [errorStep, setErrorStep] = useState<string | undefined>();
  const [uploadQueue, setUploadQueue] = useState<readonly Photo[]>([]);
  const [uploadError, setUploadError] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [photoOrderPending, setPhotoOrderPending] = useState(false);
  const submissionInFlight = useRef(false);
  const uploadInFlight = useRef(false);
  const uploadedIds = useRef(new Map<number, string>());

  useEffect(() => {
    void prepareInterfaceOverlay("play", language).catch(() => undefined);
  }, [language]);

  const visiblePhotos = photos;
  const photoLimit =
    origin === "OWNER" ? PLACE_OWNER_IMAGE_LIMIT : PLACE_FAN_PITCH_SUBMISSION_IMAGE_LIMIT;
  const previews = useMemo(() => {
    const urls = new Map<string, string>();
    for (const photo of photos) {
      if (photo.kind !== "file") continue;
      try {
        if (typeof URL.createObjectURL === "function")
          urls.set(photo.id, URL.createObjectURL(photo.file));
      } catch {
        // The upload remains available even when a preview cannot be created.
      }
    }
    return urls;
  }, [photos]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  const leaveFlow = () =>
    canPopAppHistory(window.history.state?.idx)
      ? navigate(-1)
      : navigate("/pitch", { replace: true });
  const listingDetails = completePitchListingDetails(details);
  const countryName = countryCode
    ? (new Intl.DisplayNames([language], { type: "region" }).of(countryCode) ?? countryCode)
    : "";

  function movePhoto(index: number, delta: number) {
    const photo = visiblePhotos[index];
    const target = visiblePhotos[index + delta];
    if (!photo || !target) return;
    setPhotos((current) => {
      const from = current.findIndex((item) => item.id === photo.id);
      const to = current.findIndex((item) => item.id === target.id);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      [next[from], next[to]] = [next[to]!, next[from]!];
      return next;
    });
  }

  function addImageLink() {
    const url = placeImageUrlSchema.safeParse(imageUrlDraft);
    if (
      !url.success ||
      visiblePhotos.length >= photoLimit ||
      photos.some((photo) => photo.kind === "link" && photo.url === url.data)
    )
      return;
    setPhotos((current) => [...current, { id: crypto.randomUUID(), kind: "link", url: url.data }]);
    setImageUrlDraft("");
  }

  async function uploadPhotos(placeId: string, photos: readonly Photo[]) {
    if (uploadInFlight.current) return;
    uploadInFlight.current = true;
    setUploadBusy(true);
    setUploadError("");
    const remaining: Photo[] = [];
    try {
      for (const photo of photos) {
        try {
          const uploaded = await placesApi.uploadImage(placeId, photo.file);
          uploadedIds.current.set(photo.index, uploaded.id);
        } catch {
          remaining.push(photo);
        }
      }
      setUploadQueue(remaining);
      if (remaining.length) {
        setUploadError(t("photoUploadError"));
        return;
      }
      const ordered = [...uploadedIds.current.entries()]
        .sort(([left], [right]) => left - right)
        .map(([, id]) => id);
      if (ordered.length) await placesApi.reorderImages(placeId, { imageIds: ordered });
      setPhotoOrderPending(false);
      setUploadError(t("photosUploaded"));
    } catch (reason) {
      setUploadQueue(remaining);
      setUploadError(protectedError(reason, t("photoUploadError")));
    } finally {
      uploadInFlight.current = false;
      setUploadBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInFlight.current || submissionResult) return;
    submissionInFlight.current = true;
    setPending(true);
    setError("");
    setErrorStep(undefined);
    if (!listingDetails) {
      setError(t("selectOneFormat"));
      setErrorStep("details");
      submissionInFlight.current = false;
      setPending(false);
      return;
    }
    if (visiblePhotos.length > photoLimit) {
      setError(t(origin === "OWNER" ? "photosHelpOwner" : "photosHelpFanHub"));
      setErrorStep("media");
      submissionInFlight.current = false;
      setPending(false);
      return;
    }
    const contactPhone = pitchContactPhoneSchema.safeParse(phone);
    if (!contactPhone.success) {
      setError(t("venuePhoneRequired"));
      setErrorStep("review");
      submissionInFlight.current = false;
      setPending(false);
      return;
    }
    try {
      const selectedCountryCode = countryCode ? countryCodeSchema.parse(countryCode) : null;
      const venueLocation = origin === "OWNER" ? detectedVenueLocation(selectedCountryCode) : null;
      const imageUrls = visiblePhotos.flatMap((photo) =>
        photo.kind === "link" ? [photo.url] : [],
      );
      const result = await pitchApi.suggestPlace({
        place: {
          name: name.trim(),
          address: location.address.trim(),
          city: optional(city),
          countryCode: selectedCountryCode,
          houma: optional(houma),
          latitude: location.latitude ? Number(location.latitude) : null,
          longitude: location.longitude ? Number(location.longitude) : null,
          phone: contactPhone.data,
          email: optional(email),
          websiteUrl: optional(websiteUrl),
          description: optional(description),
          imageUrls,
          menuItems: [],
          submissionOrigin: origin,
        },
        listingDetails,
        ...(venueLocation ? { venueLocation } : {}),
      });
      setSubmissionResult(result);
      if (result.outcome === "CREATED") {
        const queue: Photo[] = [];
        let linkIndex = 0;
        uploadedIds.current.clear();
        visiblePhotos.forEach((photo, index) => {
          if (photo.kind === "file") queue.push({ file: photo.file, index });
          else {
            const savedLink = result.place.images[linkIndex++];
            if (savedLink) uploadedIds.current.set(index, savedLink.id);
          }
        });
        if (queue.length) {
          setUploadQueue(queue);
          setPhotoOrderPending(true);
          void uploadPhotos(result.place.id, queue);
        }
      }
    } catch (reason) {
      setError(protectedError(reason, t("submissionError")));
      setErrorStep("review");
    } finally {
      submissionInFlight.current = false;
      setPending(false);
    }
  }

  if (!ready) {
    return (
      <div className="hooma-lane--content">
        <PlayFlowOpening onExit={leaveFlow} failed={unavailable} />
      </div>
    );
  }

  if (submissionResult) {
    if (submissionResult.outcome === "EXISTING")
      return duplicatePitchResult(submissionResult, origin, t);
    return (
      <div className="hooma-lane--content">
        <section className="place-page">
          <div className="place-submitted panel">
            <p className="eyebrow">{t("pitchSubmitted")}</p>
            <h1>{t("pitchSubmitted")}</h1>
            <p>
              {origin === "OWNER" ? t("ownerReviewConfirmation") : t("fanSubmissionConfirmation")}
            </p>
            {uploadQueue.length || uploadBusy || photoOrderPending ? (
              <p className={uploadError ? "error" : "status"} role="status">
                {uploadBusy ? t("submittingPitch") : uploadError}
              </p>
            ) : uploadError ? (
              <p className="success" role="status">
                {uploadError}
              </p>
            ) : null}
            {uploadQueue.length || photoOrderPending ? (
              <button
                type="button"
                disabled={uploadBusy}
                onClick={() => void uploadPhotos(submissionResult.place.id, uploadQueue)}
              >
                {uploadBusy ? t("submittingPitch") : t("photoRetry")}
              </button>
            ) : null}
            <div className="place-detail-actions">
              {!uploadBusy && !uploadQueue.length && !photoOrderPending ? (
                <Link to="/places/mine">{t("viewMyPlaces")}</Link>
              ) : null}
              <Link to="/pitch">{t("back")}</Link>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="hooma-lane--content">
      <form
        className="play-form pitch-add-flow hooma-canvas-fields"
        aria-label={t("addPitchHeading")}
        onSubmit={(event) => void submit(event)}
      >
        <PlayStepFlow
          errorStep={errorStep}
          onStepChange={setStep}
          onExit={leaveFlow}
          publish={{
            label: pending ? t("submittingPitch") : t("submitPitch"),
            pending,
            disabled: pending,
          }}
          alert={
            error ? (
              <p className="error" role="alert">
                {error}
              </p>
            ) : null
          }
          summary={<p className="pitch-add-flow__note">{t("reviewSummary")}</p>}
        >
          <PlayStep id="origin" title={t("originQuestion")}>
            <div className="pitch-add-flow__origins">
              {(
                [
                  ["OWNER", "ownerOption", "ownerOptionDescription"],
                  ["FANHUB", "fanHubOption", "fanHubOptionDescription"],
                ] as const
              ).map(([value, titleKey, descriptionKey]) => (
                <button
                  key={value}
                  type="button"
                  className="pitch-add-flow__origin"
                  aria-pressed={origin === value}
                  onClick={() => setOrigin(value)}
                >
                  <strong>{t(titleKey)}</strong>
                  <span>{t(descriptionKey)}</span>
                </button>
              ))}
            </div>
          </PlayStep>
          <PlayStep id="where" title={t("locationQuestion")}>
            <PlaceLocationFields
              value={location}
              onChange={setLocation}
              flow={{
                active: step === "where",
                children: (
                  <label className="play-field">
                    <span>{t("pitchName")}</span>
                    <input
                      className="play-input"
                      name="name"
                      value={name}
                      minLength={2}
                      maxLength={160}
                      required
                      onChange={(event) => setName(event.currentTarget.value)}
                    />
                  </label>
                ),
              }}
              city={city}
              countryCode={countryCode}
              houma={houma}
              showCountry
              autoFillGeography
              showCoordinates={false}
              preserveLabelOnMove={false}
              onGeographyChange={(next) => {
                setCity(next.city);
                setCountryCode(next.countryCode);
                setHouma(next.houma);
              }}
              labels={{
                address: t("streetAddress"),
                city: t("cityLabel"),
                houma: t("houma"),
                locationSearchError: t("pitchLocationSearchError"),
              }}
            />
          </PlayStep>
          <PlayStep id="details" title={t("detailsQuestion")}>
            <PitchListingDetailsFields value={details} onChange={setDetails} />
          </PlayStep>
          <PlayStep id="media" title={t("mediaQuestion")}>
            <label className="play-field">
              <span>{t("shortAbout")}</span>
              <textarea
                className="play-input pitch-add-flow__about"
                name="description"
                maxLength={2000}
                value={description}
                onChange={(event) => setDescription(event.currentTarget.value)}
              />
            </label>
            <p className="play-hint">
              {t(origin === "OWNER" ? "photosHelpOwner" : "photosHelpFanHub")}
            </p>
            <label className="play-field">
              <span>{t("photos")}</span>
              <input
                className="play-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={visiblePhotos.length >= photoLimit}
                onChange={(event) => {
                  const selected = [...(event.currentTarget.files ?? [])]
                    .slice(0, Math.max(0, photoLimit - visiblePhotos.length))
                    .map((file) => ({ id: crypto.randomUUID(), kind: "file" as const, file }));
                  setPhotos((current) => [...current, ...selected]);
                  event.currentTarget.value = "";
                }}
              />
            </label>
            <details>
              <summary>{t("addImageLink")}</summary>
              <div className="pitch-add-flow__link-add">
                <label className="play-field">
                  <span>{t("imageLink")}</span>
                  <input
                    className="play-input"
                    type="text"
                    inputMode="url"
                    value={imageUrlDraft}
                    onChange={(event) => setImageUrlDraft(event.currentTarget.value)}
                  />
                </label>
                <button
                  type="button"
                  className="play-option"
                  disabled={
                    visiblePhotos.length >= photoLimit ||
                    !placeImageUrlSchema.safeParse(imageUrlDraft).success
                  }
                  onClick={addImageLink}
                >
                  {t("addImageLink")}
                </button>
              </div>
            </details>
            <ol className="pitch-add-flow__photos">
              {visiblePhotos.map((photo, index) => {
                const src = photo.kind === "link" ? photo.url : previews.get(photo.id);
                return (
                  <li key={photo.id}>
                    {src ? <img src={src} alt="" /> : null}
                    <span>
                      {index === 0
                        ? t("coverPhoto")
                        : photo.kind === "file"
                          ? photo.file.name
                          : t("imageLink")}
                    </span>
                    <button
                      type="button"
                      disabled={index === 0}
                      aria-label={t("moveImageUp")}
                      onClick={() => movePhoto(index, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={index === visiblePhotos.length - 1}
                      aria-label={t("moveImageDown")}
                      onClick={() => movePhoto(index, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={t("removeImage")}
                      onClick={() =>
                        setPhotos((current) => current.filter((item) => item.id !== photo.id))
                      }
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ol>
          </PlayStep>
          <PlayStep id="review" title={t("reviewQuestion")}>
            {origin === "OWNER" ? (
              <p className="play-hint">{t("ownerReviewConfirmation")}</p>
            ) : null}
            <div className="pitch-add-flow__review">
              <h2>{name || t("pitchName")}</h2>
              <p>{location.address || "—"}</p>
              <p>{[city, countryName, houma].filter(Boolean).join(" · ")}</p>
              {listingDetails ? (
                <>
                  <p>
                    {t(listingDetails.environment)} · {t(listingDetails.surfaceType)}
                  </p>
                  <p>{listingDetails.formats.map(footballFormatLabel).join(" · ")}</p>
                  {listingDetails.facilities.length ? (
                    <p>{listingDetails.facilities.map((facility) => t(facility)).join(" · ")}</p>
                  ) : null}
                </>
              ) : (
                <p className="error">{t("selectOneFormat")}</p>
              )}
              {description.trim() ? <p>{description}</p> : null}
              <p>
                {visiblePhotos.length} {t("photos")}
              </p>
              <h3>{t("businessContact")}</h3>
              {[phone, email, websiteUrl].filter(Boolean).map((item) => (
                <p key={item}>{item}</p>
              ))}
            </div>
            <fieldset className="play-group">
              <legend>{t("businessContact")}</legend>
              <label className="play-field">
                <span>{t("phoneLabel")} *</span>
                <small>{t("venuePhoneRequired")}</small>
                <input
                  className="play-input"
                  type="tel"
                  required
                  aria-required="true"
                  maxLength={60}
                  value={phone}
                  onChange={(event) => setPhone(event.currentTarget.value)}
                />
              </label>
              <label className="play-field">
                <span>{t("emailLabel")}</span>
                <input
                  className="play-input"
                  type="email"
                  maxLength={320}
                  value={email}
                  onChange={(event) => setEmail(event.currentTarget.value)}
                />
              </label>
              <label className="play-field">
                <span>{t("websiteLabel")}</span>
                <input
                  className="play-input"
                  type="url"
                  maxLength={2000}
                  value={websiteUrl}
                  onChange={(event) => setWebsiteUrl(event.currentTarget.value)}
                />
              </label>
            </fieldset>
          </PlayStep>
        </PlayStepFlow>
      </form>
    </div>
  );
}
