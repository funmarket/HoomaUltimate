import { PLACE_VENUE_OWNER_IMAGE_LIMIT } from "@hooma/contracts/places";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CheckCircle, MapPin } from "lucide-react";
import { useHoomaFrontend } from "../context";
import { VenueGuide, VenueStep } from "../venues/VenueGuide";
import { useVenuesText } from "../venues/use-venues-text";
import { venueError } from "../venues/venue-presentation";
import { useVenueSharedText } from "../venues/VenueFrame";

import { usePlacesText } from "./use-places-text";
import { createPlacesApi } from "./api";
import { useVenuePlaceWriter } from "./use-venue-place-writer";
import { VenuePlaceCreateForm, type VenuePlaceSubmission } from "./VenuePlaceCreateForm";

export function VenuePlaceRegistrationPage() {
  useVenueSharedText("places", "profile", "play");
  const { t } = useVenuesText();
  const { t: placeText } = usePlacesText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const navigate = useNavigate();
  const { state } = useLocation();
  const leave = () => navigate("/places/mine", { replace: true, state });
  const writer = useVenuePlaceWriter();
  const { result, mediaPending } = writer;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [claim, setClaim] = useState("");
  const [claimSent, setClaimSent] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const inFlight = useRef(false);
  async function submit(input: VenuePlaceSubmission) {
    if (inFlight.current || result) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await writer.submit(input);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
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
      await writer.retry();
    } catch (reason) {
      setError(venueError(reason, t, "photoError"));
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
    <div className="hooma-lane--content">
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
            label: claimOpen && !claimSent ? placeText("submitClaim") : t("myPlaces"),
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
            <Link to="/places/mine" replace state={state} className="venue-prototype-outline">
              {t("myPlaces")}
            </Link>
          </VenueStep>
        </VenueGuide>
      </form>
    </div>
  );
}
