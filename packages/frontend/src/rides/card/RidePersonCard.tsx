import type { ReactNode } from "react";
import type { StatusTone } from "../mine/ride-mine-model";
import { RideStatus } from "./RideCard";

/** One person's place on a Ride: who, their status, and what can be done about it. */
export function RidePersonCard({
  name,
  note,
  status,
  actions,
  children,
}: {
  readonly name: string;
  readonly note?: string;
  readonly status: { readonly label: string; readonly tone: StatusTone };
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <article className="ride-card">
      <div className="ride-card__head ride-card__head--plain">
        <div className="ride-card__title">
          <h3 dir="auto">{name}</h3>
          {note ? <p>{note}</p> : null}
        </div>
        <RideStatus {...status} />
      </div>
      {actions}
      {children}
    </article>
  );
}
