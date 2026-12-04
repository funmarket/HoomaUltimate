import { useCallback, useMemo } from "react";
import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaFrontend } from "../context";
import { createEventApi } from "../events/api";
import { createPlayApi } from "../events/play-api";
import { formatRideTime } from "./ride-view-model";
import type { RideProductDestinationValue } from "./RideProductDestination";
import { useDestinationPages } from "./useRideDestinationPages";

const pageLimit = 20;
const control = "hooma-outline-control";
const eventChoiceKey = (event: PublicEvent) => event.id;
type EventCursor = {
  readonly play: string | null;
  readonly watch: string | null;
};

export function RideProductOptionalMatch({
  placeId,
  value,
  onChange,
  disabled,
}: {
  readonly placeId: string;
  readonly value: RideProductDestinationValue;
  readonly onChange: (value: RideProductDestinationValue) => void;
  readonly disabled?: boolean;
}) {
  const { transport } = useHoomaFrontend();
  const playApi = useMemo(() => createPlayApi(transport), [transport]);
  const watchApi = useMemo(() => createEventApi(transport), [transport]);
  const load = useCallback(
    async (cursor: EventCursor | null) => {
      const [play, watch] = await Promise.all([
        cursor?.play || !cursor
          ? playApi.openMatches({
              limit: pageLimit,
              ...(cursor?.play ? { cursor: cursor.play } : {}),
            })
          : null,
        cursor?.watch || !cursor
          ? watchApi.publicWatch({
              placeId,
              limit: pageLimit,
              ...(cursor?.watch ? { cursor: cursor.watch } : {}),
            })
          : null,
      ]);
      const next = { play: play?.nextCursor ?? null, watch: watch?.nextCursor ?? null };
      return {
        items: [...(play?.items ?? []), ...(watch?.items ?? [])].filter(
          (event) =>
            event.status === "PUBLISHED" &&
            event.placeId === placeId &&
            (event.type === "PLAY" || event.watchDetails?.kind === "MATCH"),
        ),
        nextCursor: next.play || next.watch ? next : null,
      };
    },
    [placeId, playApi, watchApi],
  );
  const page = useDestinationPages(load, eventChoiceKey);
  const currentListed = page.items.some((event) => event.id === value.matchEventId);
  return (
    <div className="ride-form__destination">
      <label className="ride-field">
        <span>Published match (optional)</span>
        <select
          value={value.matchEventId ?? ""}
          disabled={disabled}
          onChange={(change) => {
            const event = page.items.find((item) => item.id === change.target.value);
            if (event) {
              onChange({ ...value, matchEventId: event.id, matchEventLabel: event.title });
            } else if (!change.target.value) {
              const destination = { ...value, matchEventId: null };
              delete destination.matchEventLabel;
              onChange(destination);
            }
          }}
        >
          <option value="">No match</option>
          {value.matchEventId && !currentListed ? (
            <option value={value.matchEventId}>
              {value.matchEventLabel ?? "Previously saved match"}
            </option>
          ) : null}
          {page.items.map((event) => (
            <option key={event.id} value={event.id}>
              {event.title} · {formatRideTime(event.startsAt)}
            </option>
          ))}
        </select>
      </label>
      {page.loading ? <p role="status">Loading published matches…</p> : null}
      {!page.loading && !page.error && !page.items.length && !page.nextCursor ? (
        <p role="status">No published matches found at this destination.</p>
      ) : null}
      {page.error ? (
        <>
          <p role="alert">{page.error}</p>
          <button
            type="button"
            className={control}
            disabled={disabled}
            onClick={() => void page.requestPage(page.retryCursor)}
          >
            Retry matches
          </button>
        </>
      ) : null}
      {!page.error && page.nextCursor ? (
        <button
          type="button"
          className={control}
          disabled={disabled || page.loading}
          onClick={() => void page.requestPage(page.nextCursor)}
        >
          Load more matches
        </button>
      ) : null}
    </div>
  );
}
