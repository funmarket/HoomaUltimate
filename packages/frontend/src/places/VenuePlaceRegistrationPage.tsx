import { PLACE_VENUE_OWNER_IMAGE_LIMIT, type PlaceSuggestionResult } from "@hooma/contracts/places";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CheckCircle, MapPin } from "lucide-react";
import { useHoomaFrontend } from "../context";
import { VenueGuide, VenueStep } from "../venues/VenueGuide";
import { useVenuesText } from "../venues/use-venues-text";
import { useVenueSharedText } from "../venues/VenueFrame";
import { venueNewPath } from "../venues/venue-paths";
import { usePlacesText } from "./use-places-text";
import { createPlacesApi } from "./api";
import { detectedVenueLocation } from "./venue-timezone";
import { VenuePlaceCreateForm, type VenuePlaceSubmission } from "./VenuePlaceCreateForm";

export function VenuePlaceRegistrationPage() {
  useVenueSharedText("places", "profile");
  const { t } = useVenuesText();
  const { t: placeText } = usePlacesText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const navigate = useNavigate();
  const { state } = useLocation();
  const returnState = state as { venueReturn?: string; venueDraft?: unknown } | null;
  const requestedReturn = returnState?.venueReturn;
  const returnPath =
    typeof requestedReturn === "string" &&
    /^\/athletes\/venues\/(?:new|manage\/[A-Za-z0-9_-]+\/edit)$/.test(requestedReturn)
      ? requestedReturn
      : venueNewPath;
  const leave = () => navigate(returnPath, { state: { venueDraft: returnState?.venueDraft } });
  const [result, setResult] = useState<PlaceSuggestionResult>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mediaPending, setMediaPending] = useState(false);
  const [claim, setClaim] = useState("");
  const [claimSent, setClaimSent] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const inFlight = useRef(false);
  const imageIds = useRef(new Map<number, string>());
  const queue = useRef<{ index: number; file: File }[]>([]);

  async function completeGallery(placeId: string) {
    const failed: { index: number; file: File }[] = [];
    for (const entry of queue.current) {
      try {
        const image = await api.uploadImage(placeId, entry.file);
        imageIds.current.set(entry.index, image.id);
      } catch {
        failed.push(entry);
      }
    }
    queue.current = failed;
    if (failed.length) {
      setError(t("photoError"));
      return;
    }
    try {
      await api.reorderImages(placeId, {
        imageIds: [...imageIds.current].sort(([left], [right]) => left - right).map(([, id]) => id),
      });
      setMediaPending(false);
    } catch {
      setError(t("photoError"));
    }
  }
  async function submit(input: VenuePlaceSubmission) {
    if (inFlight.current || result) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    const { gallery } = input;
    const metadata = {
      name: input.name,
      address: input.address,
      city: input.city,
      countryCode: input.countryCode,
      houma: input.houma,
      latitude: input.latitude,
      longitude: input.longitude,
      phone: input.phone,
      email: input.email,
      websiteUrl: input.websiteUrl,
      imageUrl: input.imageUrl,
      imageUrls: input.imageUrls,
      menuItems: input.menuItems,
    };
    try {
      const venueLocation = detectedVenueLocation(metadata.countryCode);
      const saved = await api.suggest({
        ...metadata,
        submissionOrigin: "OWNER",
        intent: "VENUES",
        ...(venueLocation ? { venueLocation } : {}),
      });
      setResult(saved);
      if (saved.outcome === "EXISTING") return;
      let linkIndex = 0;
      for (const [index, photo] of gallery.entries()) {
        if (photo.kind === "file") queue.current.push({ index, file: photo.file });
        else {
          const image = saved.place.images[linkIndex++];
          if (!image) throw new Error(t("photoError"));
          imageIds.current.set(index, image.id);
        }
      }
      setMediaPending(true);
      await completeGallery(saved.place.id);
    } catch (reason) {
      setError(protectedError(reason, t("saveError")));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function retry() {
    if (inFlight.current || !result) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await completeGallery(result.place.id);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function submitClaim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!result || inFlight.current || claim.length < 10) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await api.claimOwnership(result.place.id, { evidence: claim });
      setClaimSent(true);
    } catch (reason) {
      setError(protectedError(reason, placeText("unableClaim")));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  if (!result)
    return (
      <VenuePlaceCreateForm
        onExit={leave}
        pending={busy}
        error={error}
        maxImages={PLACE_VENUE_OWNER_IMAGE_LIMIT}
        onSubmit={submit}
      />
    );
  const existing = result.outcome === "EXISTING";
  const canClaim = existing && result.status === "APPROVED" && !result.archivedAt;
  return (
    <form
      className="venues-flow"
      onSubmit={
        claimOpen && !claimSent
          ? (event) => void submitClaim(event)
          : (event) => {
              event.preventDefault();
              leave();
            }
      }
    >
      <VenueGuide
        presentation={{
          title: t("add"),
          closeLabel: t("closeFlow"),
          sections: [t("sectionPlace")],
        }}
        publish={{
          label: claimOpen && !claimSent ? placeText("submitClaim") : t("backToVenueListing"),
          pending: busy,
          disabled: mediaPending,
        }}
        onExit={leave}
        alert={error}
      >
        <VenueStep
          id="receipt"
          title={t(existing ? "placeExists" : "placeSubmitted")}
          section={t("sectionPlace")}
          contextIcon={<CheckCircle size={19} />}
        >
          <div className="venues-review__summary">
            <strong>{result.place.name}</strong>
            <p>
              <MapPin size={18} /> {result.place.address}
            </p>
            {!existing ? <p>{t("placeReviewNote")}</p> : null}
          </div>
          {mediaPending ? (
            <button
              type="button"
              className="venue-prototype-outline"
              disabled={busy}
              onClick={() => void retry()}
            >
              {t("retryPhotos")}
            </button>
          ) : null}
          {canClaim && !claimSent ? (
            <button
              type="button"
              className="venue-prototype-outline"
              onClick={() => setClaimOpen(!claimOpen)}
            >
              {placeText("claimHeading")}
            </button>
          ) : null}
          {claimOpen && !claimSent ? (
            <label className="venue-prototype-field">
              {placeText("ownershipEvidence")}
              <textarea
                required
                minLength={10}
                maxLength={4000}
                value={claim}
                onChange={(e) => setClaim(e.currentTarget.value)}
              />
            </label>
          ) : null}
          {claimSent ? <p role="status">{placeText("claimSent")}</p> : null}
          <Link to="/places/mine" className="venue-prototype-outline">
            {t("myPlaces")}
          </Link>
        </VenueStep>
      </VenueGuide>
    </form>
  );
}
