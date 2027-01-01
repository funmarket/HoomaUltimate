import type { VenueKind, VenuePlace } from "@hooma/contracts/venues";
import { MapPin } from "lucide-react";
import { useCallback, useState } from "react";
import { useVenuesApi } from "./api";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueAnswer } from "./VenueAnswer";
import { VenueFeedback } from "./VenueFrame";

export function ListingPlacePicker({
  value,
  initial,
  kind,
  onChange,
}: {
  readonly value: string | null;
  readonly initial?: VenuePlace | null;
  readonly kind: VenueKind;
  readonly onChange: (id: string | null) => void;
}) {
  const { t } = useVenuesText();
  const api = useVenuesApi();
  const [query, setQuery] = useState("");
  const [extra, setExtra] = useState<VenuePlace[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [morePending, setMorePending] = useState(false);
  const [moreError, setMoreError] = useState(false);

  const read = useCallback(
    (signal: AbortSignal) => api.places(kind, undefined, signal, query.trim() || undefined),
    [api, kind, query],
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
      const page = await api.places(kind, after, undefined, query.trim() || undefined);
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
      <label className="hooma-touch-field">
        {t("searchPlace")}
        <input
          type="search"
          maxLength={160}
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setExtra([]);
            setCursor(undefined);
          }}
        />
      </label>
      <VenueFeedback
        loading={source.loading}
        error={source.error || moreError ? t("readError") : undefined}
        retry={source.error ? source.retry : undefined}
      />
      <fieldset className="play-group">
        <legend>{t("existingPlace")}</legend>
        <div className="venues-answer-list">
          {visible.map((place) => (
            <VenueAnswer
              key={place.id}
              selected={value === place.id}
              icon={<MapPin size={20} aria-hidden="true" />}
              description={[place.address, place.city].filter(Boolean).join(" · ")}
              onClick={() => onChange(place.id)}
            >
              {place.name}
            </VenueAnswer>
          ))}
        </div>
        {!visible.length && !source.loading && !source.error ? <p>{t("noPlaces")}</p> : null}
      </fieldset>
      {after ? (
        <button
          className="hooma-touch-action"
          type="button"
          disabled={morePending}
          onClick={() => void more()}
        >
          {t(morePending ? "loading" : "more")}
        </button>
      ) : null}
    </div>
  );
}
