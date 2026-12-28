import type { ReactNode } from "react";

type PickupMatchCardProps = {
  readonly title: string;
  readonly dateLabel: string;
  readonly venueName?: string | null;
  readonly communityName?: string | null;
  readonly description?: string | null;
  readonly goingCount?: number | null;
  readonly capacity?: number | null;
  readonly format?: string | null;
  readonly href: string;
  /** Shows the day and the time large, in place of the single date line. */
  readonly when?: { readonly day: string; readonly time: string };
  /** A photo button in the top corner; the name is only read out. */
  readonly organiser?: {
    readonly label: string;
    readonly name: string;
    readonly avatar: ReactNode;
    readonly onOpen: () => void;
  };
  readonly labels?: {
    readonly pickup: string;
    readonly essentials: string;
    readonly going: string;
    readonly open: string;
  };
};

type IconProps = { readonly color?: string };

function CalendarIcon({ color }: IconProps = {}) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={color ? { color } : undefined}
    >
      <rect x="4" y="5.5" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M7.5 3.5v4M16.5 3.5v4M4 9h16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
function PinIcon({ color }: IconProps = {}) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={color ? { color } : undefined}
    >
      <path
        d="M12 21s6.3-5.3 6.3-11A6.3 6.3 0 1 0 5.7 10C5.7 15.7 12 21 12 21Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="12" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
function UsersIcon({ color }: IconProps = {}) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={color ? { color } : undefined}
    >
      <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.65" />
      <circle cx="16.5" cy="9" r="2.2" stroke="currentColor" strokeWidth="1.45" />
      <path
        d="M3.8 19c.45-4 2.2-6 5.2-6s4.75 2 5.2 6M14.1 14.2c2.65.1 4.3 1.7 4.8 4.8"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  );
}

const playYellow = "#f2c94c";

export function PickupMatchCard(props: PickupMatchCardProps) {
  const card = (
    <a className="pickup-match-card-pro" href={props.href}>
      {props.organiser ? null : (
        <span className="pickup-match-card-pro__pitch-mark" aria-hidden="true" />
      )}
      <div className="pickup-match-card-top">
        <span className="pickup-match-card-format">
          {props.format?.replaceAll("_", " ") || props.labels?.pickup || "Pickup"}
        </span>
        <strong>{props.title}</strong>
        {props.communityName ? <small>{props.communityName}</small> : null}
      </div>
      {props.description ? (
        <p className="pickup-match-card-description">{props.description}</p>
      ) : null}
      <div
        className="pickup-match-card-meta"
        aria-label={props.labels?.essentials ?? "Match essentials"}
      >
        {props.when ? (
          <span className="pickup-match-card-meta__date pickup-match-card-meta__date--large">
            <CalendarIcon color={playYellow} />
            <strong>{props.when.day}</strong>
            <time>{props.when.time}</time>
          </span>
        ) : (
          <span className="pickup-match-card-meta__date">
            <CalendarIcon color={playYellow} />
            {props.dateLabel}
          </span>
        )}
        {props.venueName ? (
          <span className="pickup-match-card-meta__venue">
            <PinIcon color={playYellow} />
            {props.venueName}
          </span>
        ) : null}
        {props.goingCount == null ? null : (
          <span className="pickup-match-card-meta__going">
            <UsersIcon color={playYellow} />
            <strong className="pickup-match-card-meta__count">{props.goingCount}</strong>
            {props.capacity ? (
              <strong className="pickup-match-card-meta__capacity"> / {props.capacity}</strong>
            ) : null}{" "}
            {props.labels?.going ?? "going"}
          </span>
        )}
      </div>
      <div className="pickup-match-card-cta">
        <span data-light-action="view">{props.labels?.open ?? "Match page"}</span>
      </div>
    </a>
  );
  if (!props.organiser) return card;
  const { label, name, avatar, onOpen } = props.organiser;
  return (
    <div className="pickup-match-card-frame">
      {card}
      <button
        type="button"
        className="pickup-match-card-organiser"
        aria-label={`${label} ${name}`}
        onClick={onOpen}
      >
        <span>{label}</span>
        <span className="pickup-match-card-organiser__photo" aria-hidden="true">
          {avatar}
        </span>
      </button>
    </div>
  );
}
