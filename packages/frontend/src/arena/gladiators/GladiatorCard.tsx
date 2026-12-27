import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import { AccountMenuWhistleIcon } from "@hooma/ui/shell";
import { arenaSport } from "../arena-sport";
import { athleteName } from "../athlete-name";
import type { AthleteAction, AthleteActions } from "../use-athlete-actions";
import { useArenaPicture } from "../use-arena-picture";
import "../arena-parts.css";
import "./gladiator-card.css";

/** One athlete in Arena, in short. The face opens the same card, whole. */
export function GladiatorCard({
  athlete,
  actions,
  onOpen,
}: {
  readonly athlete: ArenaAthlete;
  readonly actions: AthleteActions;
  /** Absent on the opened card. */
  readonly onOpen?: () => void;
}) {
  const name = athleteName(athlete);
  const face = <GladiatorFace athlete={athlete} />;
  return (
    <GladiatorFrame
      name={name}
      line={sportsText(athlete)}
      photo={
        onOpen ? (
          <button
            type="button"
            className="gladiator-card__photo"
            aria-label={`Open ${name}'s card`}
            onClick={onOpen}
          >
            {face}
          </button>
        ) : (
          <div className="gladiator-card__photo">{face}</div>
        )
      }
    >
      <DuelButton name={name} action={actions.challenge} />
      {actions.whistle ? (
        <CardAction className="arena-quiet" name={name} {...actions.whistle}>
          <AccountMenuWhistleIcon />
        </CardAction>
      ) : null}
    </GladiatorFrame>
  );
}

/** Challenges one athlete, from their card or their rank. */
export function DuelButton({
  name,
  action,
}: {
  readonly name: string;
  readonly action: AthleteAction;
}) {
  return (
    <CardAction className="gladiator-card__duel" name={name} {...action}>
      <span className="gladiator-card__helmet" aria-hidden="true" />
      DUEL
    </CardAction>
  );
}

/** The member's own card: no actions on themselves, only the way to their Passport. */
export function OwnGladiatorCard({
  athlete,
  shown,
  passportHref,
}: {
  readonly athlete: ArenaAthlete;
  readonly shown: boolean;
  readonly passportHref: string;
}) {
  const name = athleteName(athlete);
  return (
    <GladiatorFrame
      name={name}
      line={sportsText(athlete)}
      tag={shown ? "You" : "Hidden"}
      photo={
        <div className="gladiator-card__photo">
          <GladiatorFace athlete={athlete} />
        </div>
      }
    >
      <Link className="arena-quiet" to={passportHref}>
        My Passport
      </Link>
    </GladiatorFrame>
  );
}

/** Where a card would stand for someone who has none yet. */
export function JoinGladiatorCard({ children }: { readonly children: ReactNode }) {
  return (
    <GladiatorFrame
      name="Your place"
      line="Be a Gladiator"
      photo={
        <div className="gladiator-card__photo">
          <span className="gladiator-card__face">
            <span className="gladiator-card__helmet" aria-hidden="true" />
          </span>
        </div>
      }
    >
      {children}
    </GladiatorFrame>
  );
}

const sportsText = (athlete: ArenaAthlete) => athlete.sports.map(arenaSport).join(", ");

export function GladiatorFace({
  athlete,
}: {
  readonly athlete: Pick<ArenaAthlete, "displayName" | "nickname" | "photoUrl">;
}) {
  const photoUrl = useArenaPicture(athlete.photoUrl);
  return photoUrl ? (
    <img className="gladiator-card__face" src={photoUrl} alt="" loading="lazy" />
  ) : (
    <span className="gladiator-card__face" aria-hidden="true">
      {athleteName(athlete).slice(0, 1).toUpperCase()}
    </span>
  );
}

/** The shape every card shares: the round photo above its edge, the name, one line, one row. */
function GladiatorFrame({
  name,
  line,
  tag,
  photo,
  children,
}: {
  readonly name: string;
  readonly line: string;
  readonly tag?: string;
  readonly photo: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <article className="gladiator-card" aria-label={name}>
      {photo}
      {tag ? <small className="gladiator-card__tag">{tag}</small> : null}
      <h3 dir="auto">{name}</h3>
      <p>{line}</p>
      <div className="gladiator-card__row">{children}</div>
    </article>
  );
}

function CardAction({
  className,
  label,
  name,
  href,
  act,
  children,
}: AthleteAction & {
  readonly className: string;
  readonly name: string;
  readonly children: ReactNode;
}) {
  const shared = { className, "aria-label": `${label} ${name}` };
  return href ? (
    <a {...shared} href={href}>
      {children}
    </a>
  ) : (
    <button {...shared} type="button" onClick={act}>
      {children}
    </button>
  );
}
