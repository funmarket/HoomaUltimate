import { type PlaceManagementState } from "@hooma/contracts/places";
import { useCallback, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { useVenueRead } from "../venues/use-venue-read";
import { useVenuesText } from "../venues/use-venues-text";
import { VenueFeedback, VenueFrame, useVenueSharedText } from "../venues/VenueFrame";
import { createPlacesApi } from "./api";
import { VenuePlaceCreateForm, type VenuePlaceSubmission } from "./VenuePlaceCreateForm";
import { VenuePlaceGalleryEditor } from "./VenuePlaceGalleryEditor";
export function VenuePlaceEditPage() {
  useVenueSharedText("places", "profile", "play");
  const { placeId } = useParams();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const { t } = useVenuesText();
  const navigate = useNavigate();
  const { state } = useLocation();
  const read = useCallback(() => api.manage(placeId ?? ""), [api, placeId]);
  const { value, loading, error, retry } = useVenueRead(placeId ? read : null);
  const [updated, setUpdated] = useState<PlaceManagementState>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const lock = useRef(false);
  const place = updated ?? value;
  if (!place || !place.venueRegistration)
    return (
      <VenueFrame title={t("edit")} backTo="/places/mine">
        <VenueFeedback
          loading={loading}
          error={error || place ? t("forbidden") : undefined}
          retry={retry}
        />
      </VenueFrame>
    );
  const leave = () => navigate("/places/mine", { replace: true, state });
  async function save(input: VenuePlaceSubmission) {
    if (lock.current || !place) return;
    lock.current = true;
    setPending(true);
    setFailure("");
    try {
      await api.update(place.id, {
        name: input.name,
        address: input.address,
        latitude: input.latitude,
        longitude: input.longitude,
        city: input.city,
        countryCode: input.countryCode,
        houma: input.houma,
        phone: input.phone,
        email: input.email,
        websiteUrl: input.websiteUrl,
      });
      leave();
    } catch (reason) {
      setFailure(protectedError(reason, t("saveError")));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return (
    <VenuePlaceCreateForm
      key={place.id}
      initialPlace={place}
      galleryEditor={<VenuePlaceGalleryEditor place={place} api={api} onChange={setUpdated} />}
      maxImages={place.mediaImageLimit ?? 0}
      onExit={leave}
      error={failure}
      pending={pending}
      onSubmit={save}
    />
  );
}
