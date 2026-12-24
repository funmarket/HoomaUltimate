import type { PublicEvent } from "../events/api";
import { PinIcon, UsersIcon } from "../ui/HoomaIcons";
import "./cultural.css";

function eventDate(event: PublicEvent, locale?: string): { date: string; time: string } {
  const startsAt = new Date(event.startsAt);
  const options = { timeZone: event.timezone } as const;
  try {
    return {
      date: new Intl.DateTimeFormat(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
        ...options,
      }).format(startsAt),
      time: new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        ...options,
      }).format(startsAt),
    };
  } catch {
    return {
      date: startsAt.toLocaleDateString(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
      time: startsAt.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
    };
  }
}

export function CulturalEventCard({
  event,
  copy,
}: {
  readonly event: PublicEvent;
  readonly copy?: { readonly category: string; readonly going: string; readonly locale: string };
}) {
  const details = event.watchDetails?.kind === "CULTURAL" ? event.watchDetails : null;
  const place = event.place;
  if (!details || !place) return null;
  const { date, time } = eventDate(event, copy?.locale);
  const category =
    copy?.category ??
    details.culturalCategory.charAt(0) + details.culturalCategory.slice(1).toLowerCase();
  const location = [place.houma, place.city].filter(Boolean).join(" · ") || place.address;

  return (
    <article className="watch-cultural-card">
      <a className="watch-cultural-card__media" href={`/events/${event.id}`}>
        {details.imageUrl ? <img src={details.imageUrl} alt="" /> : <span>{category}</span>}
        <span className="watch-cultural-card__category">{category}</span>
      </a>
      <div className="watch-cultural-card__body">
        <div className="watch-cultural-card__time">
          <strong>{date}</strong>
          <span>{time}</span>
        </div>
        <a className="watch-cultural-card__title" href={`/events/${event.id}`}>
          {event.title}
        </a>
        {event.description ? <p>{event.description}</p> : null}
        <div className="watch-cultural-card__meta">
          <a href={`/places/${place.id}?eventId=${encodeURIComponent(event.id)}`}>
            <PinIcon />
            <span>
              <strong>{place.name}</strong>
              <small>{location}</small>
            </span>
          </a>
          <span>
            <UsersIcon /> {event._count.rsvps} {copy?.going ?? "going"}
          </span>
        </div>
      </div>
    </article>
  );
}
