import { useEffect, useMemo, useState } from "react";
import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaFrontend } from "../context";
import { createEventApi } from "../events/api";
import { createPlayApi } from "../events/play-api";

/**
 * The one published-Event selector for Ride destinations and pickups. It reads the existing
 * public Event lists: Watch football events only, or Play matches plus Watch events. It emits
 * the canonical PublicEvent so callers store only the Event reference.
 */
export type RideEventSource = "watch" | "published";

export function RideEventSelect({
  source,
  label,
  value,
  onChange,
}: {
  readonly source: RideEventSource;
  readonly label: string;
  readonly value: string;
  readonly onChange: (event: PublicEvent | null) => void;
}) {
  const { transport } = useHoomaFrontend();
  const eventApi = useMemo(() => createEventApi(transport), [transport]);
  const playApi = useMemo(() => createPlayApi(transport), [transport]);
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const request =
      source === "watch"
        ? eventApi.publicWatch().then((watch) => watch.items)
        : Promise.all([playApi.openMatches(), eventApi.publicWatch()]).then(
            ([playEvents, watchEvents]) => [...playEvents.items, ...watchEvents.items],
          );
    void request
      .then((items) => {
        if (active) setEvents(items);
      })
      .catch(() => {
        if (active) setEvents([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [eventApi, playApi, source]);

  return (
    <label className="play-field">
      <span>{label}</span>
      <select
        className="play-input"
        value={value}
        required
        onChange={(event) =>
          onChange(events.find((item) => item.id === event.target.value) ?? null)
        }
      >
        <option value="">{loading ? "Loading events..." : "Choose a published event"}</option>
        {events.map((eventItem) => (
          <option key={eventItem.id} value={eventItem.id}>
            {eventLabel(eventItem)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function eventLabel(eventItem: PublicEvent): string {
  const when = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(eventItem.startsAt));
  const place = eventItem.place?.name ?? eventItem.venueName ?? eventItem.address;
  return [eventItem.title, when, place].filter(Boolean).join(" - ");
}
