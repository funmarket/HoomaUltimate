import { useEffect, useRef, useState } from "react";
import { placeVenueLocationPairSchema, type PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { PitchVenueMapLocation } from "./PitchVenueMapLocation";
import { usePitchText } from "./use-pitch-text";

export function PitchVenueLocationEditor({
  place,
  onSaved,
  canConfigureTimezone = false,
}: {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
  readonly canConfigureTimezone?: boolean;
}) {
  const { t } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const currentPlace = useRef<string | null>(place.id);
  currentPlace.current = place.id;
  useEffect(
    () => () => {
      currentPlace.current = null;
    },
    [],
  );
  const [timezone, setTimezone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function saveTimezone() {
    const parsed = placeVenueLocationPairSchema.safeParse({
      countryCode: place.countryCode,
      timezone: timezone.trim(),
    });
    if (!parsed.success) return setError(t("venueTimezoneInvalid"));
    setError("");
    setBusy(true);
    try {
      await createPlacesApi(transport).updateVenueLocation(place.id, {
        ...parsed.data,
        onlyIfTimezoneUnset: true,
      });
      if (currentPlace.current === place.id) onSaved();
    } catch (reason) {
      setError(protectedError(reason, t("venueTimezoneInvalid")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PitchVenueMapLocation key={place.id} place={place} onSaved={onSaved} />
      {canConfigureTimezone && place.countryCode && !place.timezone ? (
        <div className="hooma-form__section">
          <label className="hooma-field">
            <span>{t("venueTimezone")}</span>
            <input
              value={timezone}
              maxLength={100}
              onChange={(event) => setTimezone(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            disabled={busy}
            onClick={() => void saveTimezone()}
          >
            {t("saveVenueTimezone")}
          </button>
          {error ? <p role="alert">{error}</p> : null}
        </div>
      ) : null}
    </>
  );
}
