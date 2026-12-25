import { useEffect, useRef, type ReactNode } from "react";
import type { RideMeetingPoint } from "@hooma/contracts/rides";
import { RIDE_CHAT_HASH } from "./ride-chat";
import { formatRideTime } from "./ride-view-model";
import { RideLockIcon, RideRouteIcon } from "./RideIcons";
import { RidePrivateMeetingPointMap } from "./RidePrivateMeetingPointMap";

/**
 * The one private coordination card of a Ride, for Share a Seat and Pick Me Up and for both roles. It
 * composes only: the Ride domain decides who may see it, the Whistle owns the conversation and the
 * Global Maps layer owns the route. Every section below the header is optional, so a section a
 * participant is not entitled to, or that has no genuine data, renders nothing at all.
 */
export function RideCoordinationCard({
  product,
  viewer,
  statusLabel,
  timeLabel,
  time,
  counterpartLabel,
  counterpartName,
  meetingPoint,
  route,
  controls,
  whistle,
}: {
  /** The journey's own label: "Share a Seat", or the Request's `rideDirectionLabel`. */
  readonly product: string;
  readonly viewer: "Driver" | "Passenger";
  /** The Ride's current status as the caller already presents it (for example "Accepted"). */
  readonly statusLabel: string;
  readonly timeLabel: string;
  /** ISO time, or null when no time is known: the card then says nothing about time. */
  readonly time: string | null;
  readonly counterpartLabel?: string;
  readonly counterpartName?: string | null;
  /** The authorized meeting point area (see RideCoordinationMeetingPoint). Omit when not applicable. */
  readonly meetingPoint?: ReactNode;
  /**
   * Reserved for the Global Maps route presentation (road distance, driving time, ETA, View journey).
   * Pass it only when genuine, authorized routing data exists; this card never computes route values.
   */
  readonly route?: ReactNode;
  /** The existing lifecycle actions this participant may take. */
  readonly controls?: ReactNode;
  /** The existing private Whistle board. It hides itself when the server refuses access. */
  readonly whistle: ReactNode;
}) {
  const chat = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.location.hash === RIDE_CHAT_HASH) chat.current?.scrollIntoView?.({ block: "start" });
  }, []);
  return (
    <section className="ride-coordination" aria-label="Ride coordination">
      <header className="ride-coordination__header">
        <span className="ride-coordination__icon" aria-hidden="true">
          <RideRouteIcon />
        </span>
        <div>
          <h2>Ride Coordination</h2>
          <p className="muted">
            {product} · {viewer} view
          </p>
        </div>
        <span className="ride-coordination__status">{statusLabel}</span>
      </header>
      {time || counterpartName ? (
        <dl className="ride-coordination__facts">
          {time ? (
            <div>
              <dt>{timeLabel}</dt>
              <dd>{formatRideTime(time)}</dd>
            </div>
          ) : null}
          {counterpartName ? (
            <div>
              <dt>{counterpartLabel ?? "Participant"}</dt>
              <dd>{counterpartName}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {meetingPoint}
      {route}
      {controls ? <div className="ride-actions">{controls}</div> : null}
      <div ref={chat}>{whistle}</div>
    </section>
  );
}

/**
 * The authorized meeting-point section. Not shared yet and shared are different, privacy-safe states:
 * no coordinates are drawn before the Ride domain has authorized them for this participant.
 */
export function RideCoordinationMeetingPoint({
  meetingPoint,
  sharedLabel = "Meeting point",
  notSharedText,
}: {
  readonly meetingPoint: Pick<RideMeetingPoint, "label" | "latitude" | "longitude"> | null;
  readonly sharedLabel?: string;
  readonly notSharedText: string;
}) {
  return (
    <div className="ride-meeting-point">
      <strong className="ride-coordination__section">
        <RideLockIcon aria-hidden="true" /> {sharedLabel}
      </strong>
      {meetingPoint ? (
        <>
          <span>{meetingPoint.label}</span>
          <RidePrivateMeetingPointMap meetingPoint={meetingPoint} />
        </>
      ) : (
        <span>{notSharedText}</span>
      )}
    </div>
  );
}
