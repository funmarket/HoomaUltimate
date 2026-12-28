import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import { sportLabel } from "../../athletes/sports";
import type { AthleteAction } from "../arena-context";
import { athleteName } from "../athlete-name";
import { GladiatorFace } from "./GladiatorFace";
import "./gladiator-full-card.css";

/** The whole Gladiator card: who they are, what they do, and the one thing to do with it. */
export function GladiatorFullCard({
  athlete,
  own,
  challenge,
  whistle,
  passportHref,
  onLeave,
}: {
  readonly athlete: ArenaAthlete;
  readonly own: boolean;
  readonly challenge: AthleteAction;
  /** Null where there is no Whistle to open. */
  readonly whistle: AthleteAction | null;
  readonly passportHref: string;
  readonly onLeave: () => void;
}) {
  const name = athleteName(athlete);
  return (
    <article className="gcard" aria-label={`${name}, Gladiator card`}>
      <header>
        <i className="gcard__helmet" aria-hidden="true" />
        <div>
          <small>HOOMA ARENA</small>
          <strong>GLADIATOR</strong>
        </div>
      </header>
      <div className="gcard__body">
        <div className="gcard__left">
          <GladiatorFace athlete={athlete} />
          {whistle ? <OpenToWhistle action={own ? null : whistle} name={name} /> : null}
        </div>
        <div className="gcard__right">
          <p className="gcard__sports">
            <b>{athlete.sports.map((sport) => sportLabel(sport).toUpperCase()).join(" · ")}</b>
            {own ? <em>YOUR CARD</em> : null}
          </p>
          <span className="gcard__label">ATHLETE NAME</span>
          <h3 dir="auto">{athlete.displayName}</h3>
          <div className="gcard__id">
            <span className="gcard__label">HOOMA ID</span>
            {athlete.nickname ? <b dir="auto">{athlete.nickname}</b> : null}
            <small dir="ltr">@{athlete.username}</small>
          </div>
          <div className="gcard__bars" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </div>
      {own ? (
        <Link className="gcard__main" to={passportHref} onClick={onLeave}>
          MY PASSPORT
        </Link>
      ) : (
        <Action className="gcard__main" label={`${challenge.label} ${name}`} action={challenge}>
          DUEL
        </Action>
      )}
    </article>
  );
}

/** Says they can be written to; on someone else's card a tap writes. */
function OpenToWhistle({
  action,
  name,
}: {
  readonly action: AthleteAction | null;
  readonly name: string;
}) {
  const face = (
    <>
      <i aria-hidden="true" />
      OPEN TO WHISTLE
    </>
  );
  if (!action) return <span className="gcard__pill">{face}</span>;
  return (
    <Action className="gcard__pill" label={`${action.label} ${name}`} action={action}>
      {face}
    </Action>
  );
}

function Action({
  className,
  label,
  action,
  children,
}: {
  readonly className: string;
  readonly label: string;
  readonly action: AthleteAction;
  readonly children: ReactNode;
}) {
  return action.href ? (
    <a className={className} aria-label={label} href={action.href}>
      {children}
    </a>
  ) : (
    <button className={className} aria-label={label} type="button" onClick={action.act}>
      {children}
    </button>
  );
}
