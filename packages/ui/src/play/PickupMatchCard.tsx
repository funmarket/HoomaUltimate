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
  /** The listed card: day and time large, and a fill bar under the going count. */
  readonly when?: { readonly day: string; readonly time: string };
  /** A photo button above the kickoff time; the name is only read out. */
  readonly organiser?: {
    readonly label: string;
    readonly name: string;
    readonly avatar: ReactNode;
    readonly onOpen: () => void;
  };
  /** A control in the card's bottom corner, beside the card link rather than inside it. */
  readonly action?: ReactNode;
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

/** How full a game is, in percent; null when there is no capacity to measure against. */
function filledPercent(going: number, capacity: number | null | undefined) {
  return capacity ? Math.min(100, Math.max(0, (going / capacity) * 100)) : null;
}

export function PickupMatchCard(props: PickupMatchCardProps) {
  const filled =
    props.when && props.goingCount != null ? filledPercent(props.goingCount, props.capacity) : null;
  const count =
    props.goingCount == null ? null : (
      <>
        <UsersIcon color={playYellow} />
        <strong className="pickup-match-card-meta__count">{props.goingCount}</strong>
        {props.capacity ? (
          <strong className="pickup-match-card-meta__capacity"> / {props.capacity}</strong>
        ) : null}{" "}
        {props.labels?.going ?? "going"}
      </>
    );
  const aligned = Boolean(props.organiser && props.when && !props.action);
  const body = (
    <>
      {props.description ? (
        <p className="pickup-match-card-description">{props.description}</p>
      ) : null}
      <div
        className="pickup-match-card-meta"
        aria-label={props.labels?.essentials ?? "Match essentials"}
      >
        {props.when ? (
          <span className="pickup-match-card-meta__date pickup-match-card-meta__date--large">
            {aligned ? (
              <span className="pickup-match-card-meta__date-lead">
                <CalendarIcon color={playYellow} />
                <strong>{props.when.day}</strong>
              </span>
            ) : (
              <>
                <CalendarIcon color={playYellow} />
                <strong>{props.when.day}</strong>
              </>
            )}
            <time>{props.when.time}</time>
          </span>
        ) : (
          <span className="pickup-match-card-meta__date">
            <CalendarIcon color={playYellow} />
            {props.dateLabel}
          </span>
        )}
        {props.venueName ? (
          <span
            className={`pickup-match-card-meta__venue${
              props.when ? " pickup-match-card-meta__venue--listed" : ""
            }`}
          >
            <PinIcon color={playYellow} />
            {props.venueName}
          </span>
        ) : null}
        {count == null ? null : props.when ? (
          <div className="pickup-match-card-attendance">
            <p>{count}</p>
            {filled == null ? null : (
              <div className="pickup-match-card-attendance__track" aria-hidden="true">
                <div
                  className="pickup-match-card-attendance__fill"
                  style={{ width: `${filled.toFixed(2)}%` }}
                />
              </div>
            )}
          </div>
        ) : (
          <span className="pickup-match-card-meta__going">{count}</span>
        )}
      </div>
      <div className="pickup-match-card-cta">
        <span data-light-action="view">{props.labels?.open ?? "Match page"}</span>
      </div>
    </>
  );
  const card = (
    <a className="pickup-match-card-pro" href={props.href}>
      {props.organiser ? null : (
        <span className="pickup-match-card-pro__pitch-mark" aria-hidden="true" />
      )}
      <div className="pickup-match-card-top">
        <span
          className={`pickup-match-card-format${
            /^\d/.test(props.format ?? "") ? " pickup-match-card-format--numbers" : ""
          }`}
        >
          {props.format?.replaceAll("_", " ") || props.labels?.pickup || "Pickup"}
        </span>
        <strong>{props.title}</strong>
        {props.communityName ? <small>{props.communityName}</small> : null}
      </div>
      {aligned ? <div className="pickup-match-card-body">{body}</div> : body}
    </a>
  );
  if (props.action)
    return (
      <div className="pickup-match-card-frame pickup-match-card-frame--action">
        {card}
        <div className="pickup-match-card-action">{props.action}</div>
      </div>
    );
  if (!props.organiser) return card;
  const { label, name, avatar, onOpen } = props.organiser;
  return (
    <div className={`pickup-match-card-frame${aligned ? " pickup-match-card-frame--aligned" : ""}`}>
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
