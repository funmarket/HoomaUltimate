import type { VenuePlace } from "@hooma/contracts/venues";
import { MapPin } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { useVenuesApi } from "./api";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueFeedback } from "./VenueFrame";

export function ListingPlacePicker({
  value,
  initial,
  classroom,
  returnState,
  onChange,
}: {
  readonly value: string | null;
  readonly initial?: VenuePlace | null;
  readonly classroom: boolean;
  readonly returnState: { venueReturn: string; venueDraft: unknown };
  readonly onChange: (id: string | null) => void;
}) {
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const { transport } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const [query, setQuery] = useState("");
  const [extra, setExtra] = useState<VenuePlace[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [morePending, setMorePending] = useState(false);
  const [moreError, setMoreError] = useState(false);

  const read = useCallback(
    async (signal: AbortSignal) => {
      if (!classroom) return api.places(undefined, signal);
      const places = await placesApi.list();
      return {
        places: places.filter((place) => place.countryCode && place.timezone),
        nextCursor: null,
      };
    },
    [api, classroom, placesApi],
  );
  const source = useVenueRead(read);
  const places = [...(source.value?.places ?? []), ...extra];
  if (initial && !places.some(({ id }) => id === initial.id)) places.unshift(initial);
  const normalized = query.trim().toLocaleLowerCase();
  const visible = places.filter((place) =>
    [place.name, place.city, place.address].some((item) =>
      item?.toLocaleLowerCase().includes(normalized),
    ),
  );
  const after = cursor === undefined ? source.value?.nextCursor : cursor;

  async function more() {
    if (!after || morePending) return;
    setMorePending(true);
    setMoreError(false);
    try {
      const page = await api.places(after);
      setExtra((current) => [...current, ...page.places]);
      setCursor(page.nextCursor);
    } catch {
      setMoreError(true);
    } finally {
      setMorePending(false);
    }
  }

  return (
    <div className="venues-fields">
      <label className="venues-field">
        {t("searchPlace")}
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>
      <VenueFeedback
        loading={source.loading}
        error={source.error || moreError ? t("readError") : undefined}
        retry={source.error ? source.retry : undefined}
      />
      <fieldset className="play-group">
        <legend>{t("existingPlace")}</legend>
        <div className="play-options play-options--rail">
          {classroom ? (
            <label className="play-option">
              <input
                type="radio"
                name="listing-place"
                checked={value === null}
                onChange={() => onChange(null)}
              />
              <span>{t("independent")}</span>
            </label>
          ) : null}
          {visible.map((place) => (
            <label key={place.id} className="play-option">
              <input
                type="radio"
                name="listing-place"
                checked={value === place.id}
                onChange={() => onChange(place.id)}
              />
              <MapPin aria-hidden="true" size={18} />
              <span dir="auto">{place.name}</span>
              <small dir="auto">{[place.address, place.city].filter(Boolean).join(" · ")}</small>
            </label>
          ))}
        </div>
        {!visible.length && !source.loading && !source.error ? <p>{t("noPlaces")}</p> : null}
      </fieldset>
      {after ? (
        <button
          className="hooma-outline-control hooma-action"
          type="button"
          disabled={morePending}
          onClick={() => void more()}
        >
          {t(morePending ? "loading" : "more")}
        </button>
      ) : null}
      <div className="venues-row">
        <Link className="hooma-outline-control hooma-action" to="/places/new" state={returnState}>
          {t("createPlace")}
        </Link>
        <Link className="hooma-outline-control hooma-action" to="/places/mine">
          {t("myPlaces")}
        </Link>
      </div>
    </div>
  );
}
