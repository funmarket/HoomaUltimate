import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { PlaceSubmissionOrigin } from "@hooma/contracts/places";
import { footballFormatLabel } from "@hooma/contracts/football-format";
import { countryCodeSchema } from "@hooma/contracts/countries";
import type { PitchListingDetailsDraft } from "./PitchListingDetailsFields";
import {
  completePitchListingDetails,
  emptyPitchListingDetails,
  PitchListingDetailsFields,
} from "./PitchListingDetailsFields";
import type { PitchPlaceSuggestionResult } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import {
  PlaceLocationFields,
  type PlaceLocationDraft,
} from "../places/PlaceLocationFields";
import { createPlacesApi } from "../places/api";
import { createPitchApi } from "./api";
import { usePitchText } from "./use-pitch-text";
import { detectedVenueLocation } from "../places/venue-timezone";
import { PlayFlowOpening } from "../events/PlayFlowOpening";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { prepareInterfaceOverlay, useHoomaTranslation } from "@hooma/ui/i18n";
import "./pitch-add-flow.css";

type Photo = { file: File; index: number };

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
              <a className="place-primary-link" href={`/places/${placeId}`}>
                {t("viewExistingPlace")}
              </a>
            ) : null}
            {activeApproved && origin === "OWNER" ? (
              <a href={`/pitch/manage?placeId=${encodeURIComponent(placeId)}`}>
                {t("continuePitchSetup")}
              </a>
            ) : null}
            {activeApproved && origin === "OWNER" ? (
              <a href={`/places/${placeId}?claim=1`}>{t("claimPlace")}</a>
            ) : null}
            <a href="/pitch">Back to Pitch</a>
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
  const [location, setLocation] = useState<PlaceLocationDraft>(emptyLocation);
  const [city, setCity] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [houma, setHouma] = useState("");
  const [name, setName] = useState("");
  const [details, setDetails] = useState<PitchListingDetailsDraft>(
    emptyPitchListingDetails,
  );
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [files, setFiles] = useState<readonly File[]>([]);
  const [imageUrls, setImageUrls] = useState<readonly string[]>([]);
  const [imageUrlDraft, setImageUrlDraft] = useState("");
  const [submissionResult, setSubmissionResult] =
    useState<PitchPlaceSuggestionResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [errorStep, setErrorStep] = useState<string | undefined>();
  const [uploadQueue, setUploadQueue] = useState<readonly Photo[]>([]);
  const [uploadError, setUploadError] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [photoOrderPending, setPhotoOrderPending] = useState(false);
  const uploadInFlight = useRef(false);
  const uploadedIds = useRef(new Map<number, string>());

  useEffect(() => {
    void prepareInterfaceOverlay("play", language).catch(() => undefined);
  }, [language]);

  const previews = useMemo(
    () =>
      files.map((file) => {
        try {
          return typeof URL.createObjectURL === "function"
            ? URL.createObjectURL(file)
            : "";
        } catch {
          return "";
        }
      }),
    [files],
  );
  useEffect(
    () => () => previews.forEach((url) => url && URL.revokeObjectURL(url)),
    [previews],
  );

  const leaveFlow = () => navigate("/pitch", { replace: true });
  const listingDetails = completePitchListingDetails(details);
  const countryName = countryCode
    ? (new Intl.DisplayNames([language], { type: "region" }).of(countryCode) ??
      countryCode)
    : "";

  function moveFile(index: number, delta: number) {
    const next = [...files];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    setFiles(next);
  }

  function moveImageLink(index: number, delta: number) {
    const next = [...imageUrls];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    setImageUrls(next);
  }

  async function uploadPhotos(placeId: string, photos: readonly Photo[]) {
    if (uploadInFlight.current) return;
    uploadInFlight.current = true;
    setUploadBusy(true);
    setUploadError("");
    const remaining: Photo[] = [];
    for (const photo of photos) {
      try {
        const uploaded = await placesApi.uploadImage(placeId, photo.file);
        uploadedIds.current.set(photo.index, uploaded.id);
      } catch {
        remaining.push(photo);
      }
    }
    try {
      const ordered = [...uploadedIds.current.entries()]
        .sort(([left], [right]) => left - right)
        .map(([, id]) => id);
      if (ordered.length)
        await placesApi.reorderImages(placeId, { imageIds: ordered });
      setUploadQueue(remaining);
      setUploadError(
        remaining.length ? t("photoUploadError") : t("photosUploaded"),
      );
    } catch (reason) {
      setUploadQueue(remaining);
      setUploadError(protectedError(reason, t("photoUploadError")));
    } finally {
      setUploadBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submissionResult) return;
    setPending(true);
    setError("");
    setErrorStep(undefined);
    if (!listingDetails) {
      setError(t("selectOneFormat"));
      setErrorStep("details");
      setPending(false);
      return;
    }
    try {
      const selectedCountryCode = countryCode
        ? countryCodeSchema.parse(countryCode)
        : null;
      const venueLocation =
        origin === "OWNER" ? detectedVenueLocation(selectedCountryCode) : null;
      const result = await pitchApi.suggestPlace({
        place: {
          name: name.trim(),
          address: location.address.trim(),
          city: optional(city),
          countryCode: selectedCountryCode,
          houma: optional(houma),
          latitude: location.latitude ? Number(location.latitude) : null,
          longitude: location.longitude ? Number(location.longitude) : null,
          phone: optional(phone),
          email: optional(email),
          websiteUrl: optional(websiteUrl),
          description: optional(description),
          imageUrls: origin === "FANHUB" ? [...imageUrls] : [],
          submissionOrigin: origin,
        },
        listingDetails,
        ...(venueLocation ? { venueLocation } : {}),
      });
      setSubmissionResult(result);
      if (origin === "OWNER" && result.outcome === "CREATED" && files.length) {
        const queue = files.map((file, index) => ({ file, index }));
        setUploadQueue(queue);
        setPhotoOrderPending(true);
        void uploadPhotos(result.place.id, queue);
      }
    } catch (reason) {
      setError(protectedError(reason, t("submissionError")));
      setErrorStep("review");
    } finally {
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
              {origin === "OWNER"
                ? t("ownerReviewConfirmation")
                : t("fanSubmissionConfirmation")}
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
                onClick={() =>
                  void uploadPhotos(submissionResult.place.id, uploadQueue)
                }
              >
                {uploadBusy ? t("submittingPitch") : t("photoRetry")}
              </button>
            ) : null}
            <div className="place-detail-actions">
              <a href="/pitch">{t("back")}</a>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="hooma-lane--content">
      <form
        className="play-form pitch-add-flow"
        aria-label={t("addPitchHeading")}
        onSubmit={(event) => void submit(event)}
      >
        <PlayStepFlow
          errorStep={errorStep}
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
          <PlayStep id="location" title={t("locationQuestion")}>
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
            <PlaceLocationFields
              value={location}
              onChange={setLocation}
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
                location: t("locationFieldLabel"),
                address: t("streetAddress"),
                chooseOnMap: t("searchOrMap"),
                chooseGps: t("chooseGps"),
                city: t("cityLabel"),
                houma: t("houma"),
                closePicker: t("closePicker"),
                closeGpsPicker: t("closeGpsPicker"),
                locationHint: t("locationHint"),
                loadingLocationPicker: t("loadingLocationPicker"),
                invalidAddress: t("invalidPitchAddress"),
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
            {origin === "OWNER" ? (
              <>
                <p className="play-hint">{t("photosHelpOwner")}</p>
                <label className="play-field">
                  <span>{t("photos")}</span>
                  <input
                    className="play-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(event) =>
                      setFiles(
                        [...(event.currentTarget.files ?? [])].slice(0, 3),
                      )
                    }
                  />
                </label>
                <ol className="pitch-add-flow__photos">
                  {files.map((file, index) => (
                    <li key={`${file.name}-${file.lastModified}-${index}`}>
                      {previews[index] ? (
                        <img src={previews[index]} alt="" />
                      ) : null}
                      <span>{index === 0 ? t("coverPhoto") : file.name}</span>
                      <button
                        type="button"
                        disabled={index === 0}
                        aria-label={t("moveImageUp")}
                        onClick={() => moveFile(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={index === files.length - 1}
                        aria-label={t("moveImageDown")}
                        onClick={() => moveFile(index, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={t("removeImage")}
                        onClick={() =>
                          setFiles(files.filter((_, item) => item !== index))
                        }
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <>
                <p className="play-hint">{t("photosHelpFanHub")}</p>
                <div className="pitch-add-flow__link-add">
                  <label className="play-field">
                    <span>{t("imageLink")}</span>
                    <input
                      className="play-input"
                      type="url"
                      value={imageUrlDraft}
                      onChange={(event) =>
                        setImageUrlDraft(event.currentTarget.value)
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="play-option"
                    disabled={
                      imageUrls.length >= 4 ||
                      !/^https?:\/\//i.test(imageUrlDraft)
                    }
                    onClick={() => {
                      setImageUrls([...imageUrls, imageUrlDraft.trim()]);
                      setImageUrlDraft("");
                    }}
                  >
                    {t("addImageLink")}
                  </button>
                </div>
                <ol className="pitch-add-flow__photos">
                  {imageUrls.map((url, index) => (
                    <li key={url}>
                      <img src={url} alt="" />
                      <span>
                        {index === 0 ? t("coverPhoto") : t("imageLink")}
                      </span>
                      <button
                        type="button"
                        disabled={index === 0}
                        aria-label={t("moveImageUp")}
                        onClick={() => moveImageLink(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={index === imageUrls.length - 1}
                        aria-label={t("moveImageDown")}
                        onClick={() => moveImageLink(index, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={t("removeImage")}
                        onClick={() =>
                          setImageUrls(
                            imageUrls.filter((_, item) => item !== index),
                          )
                        }
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </PlayStep>
          <PlayStep id="review" title={t("reviewQuestion")}>
            <div className="pitch-add-flow__review">
              <h2>{name || t("pitchName")}</h2>
              <p>{location.address || "—"}</p>
              <p>{[city, countryName, houma].filter(Boolean).join(" · ")}</p>
              {listingDetails ? (
                <>
                  <p>
                    {t(listingDetails.environment)} ·{" "}
                    {t(listingDetails.surfaceType)}
                  </p>
                  <p>
                    {listingDetails.formats
                      .map(footballFormatLabel)
                      .join(" · ")}
                  </p>
                  {listingDetails.facilities.length ? (
                    <p>
                      {listingDetails.facilities
                        .map((facility) => t(facility))
                        .join(" · ")}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="error">{t("selectOneFormat")}</p>
              )}
              {description.trim() ? <p>{description}</p> : null}
              <p>
                {origin === "OWNER" ? files.length : imageUrls.length}{" "}
                {t("photos")}
              </p>
              <h3>{t("businessContact")}</h3>
              {[phone, email, websiteUrl].filter(Boolean).map((item) => (
                <p key={item}>{item}</p>
              ))}
            </div>
            <fieldset className="play-group">
              <legend>{t("businessContact")}</legend>
              <label className="play-field">
                <span>{t("phoneLabel")}</span>
                <input
                  className="play-input"
                  type="tel"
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
