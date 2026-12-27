import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import { sportLabel } from "../../athletes/sports";
import { SportingHudPortrait } from "../../ui/SportingHudPortrait";
import { SportingHudRail } from "../../ui/SportingHudRail";
import { athleteName } from "../athlete-name";
import { useArenaPicture } from "../use-arena-picture";
import type { AthleteAction } from "../use-athlete-actions";
import "./gladiator-card.css";

type CardProps = {
  readonly athlete: ArenaAthlete;
  readonly passportHref: string;
  /** Already on their Passport: the face leads nowhere. */
  readonly here?: boolean;
} & (
  | {
      readonly actions: {
        readonly challenge: AthleteAction | null;
        readonly whistle: AthleteAction | null;
      };
      readonly own?: never;
    }
  /** The member's own card: no actions on themselves, only the way to their Passport. */
  | { readonly own: { readonly shown: boolean }; readonly actions?: never }
);

/** One athlete in Arena, in short. Tapping it opens their Athlete Passport. */
export function GladiatorCard({ athlete, passportHref, here, own, actions }: CardProps) {
  const name = athleteName(athlete);
  const whistle = own ? own.shown : Boolean(actions?.whistle);
  return (
    <GladiatorFrame
      label={name}
      athlete={athlete}
      badge={
        own && !own.shown ? (
          <span className="gladiator-card__badge gladiator-card__badge--off">HIDDEN</span>
        ) : whistle ? (
          <span className="gladiator-card__badge">OPEN TO WHISTLE</span>
        ) : null
      }
      // Another athlete's card opens their Passport only when they linked the two.
      {...(here || !(own || athlete.passportOpen) ? {} : { to: passportHref })}
      foot={
        own ? (
          <Link className="gladiator-card__action" to={passportHref}>
            MY PASSPORT
          </Link>
        ) : actions?.challenge || actions?.whistle ? (
          <>
            {[actions.challenge, actions.whistle].map((action, index) =>
              action ? (
                <CardAction key={action.label} name={name} lead={index === 0} {...action} />
              ) : null,
            )}
          </>
        ) : null
      }
    >
      <div className="gladiator-card__heading">
        <span>{athlete.sports.map(sportLabel).join(" · ")}</span>
        {own ? <small>YOUR CARD</small> : null}
      </div>
      <span className="gladiator-card__caption">ATHLETE NAME</span>
      <h3 className="gladiator-card__name" dir="auto">
        {name}
      </h3>
      <div className="gladiator-card__id">
        <span className="gladiator-card__caption">HOOMA ID</span>
        <strong dir="auto">{athlete.displayName}</strong>
        <small>@{athlete.username}</small>
      </div>
    </GladiatorFrame>
  );
}

function CardAction({
  label,
  name,
  lead,
  href,
  act,
}: AthleteAction & { readonly name: string; readonly lead: boolean }) {
  const shared = {
    className: `gladiator-card__action${lead ? " gladiator-card__action--lead" : ""}`,
    "aria-label": `${label} ${name}`,
  };
  return href ? (
    <a {...shared} href={href}>
      {label}
    </a>
  ) : (
    <button {...shared} type="button" onClick={act}>
      {label}
    </button>
  );
}

/** The shape every card shares: the rail, the photo, the words, the stripes, and the buttons. */
export function GladiatorFrame({
  label,
  athlete,
  badge,
  to,
  foot,
  children,
}: {
  readonly label: string;
  readonly athlete: Pick<ArenaAthlete, "photoUrl" | "displayName"> | null;
  readonly badge?: ReactNode;
  /** The whole face leads here. */
  readonly to?: string;
  readonly foot: ReactNode;
  readonly children: ReactNode;
}) {
  const photoUrl = useArenaPicture(athlete?.photoUrl ?? null);
  const face = (
    <>
      <SportingHudPortrait
        panelClass="gladiator-card__portrait"
        portraitClass="gladiator-card__photo"
        photoUrl={photoUrl}
        fallback={athlete?.displayName.slice(0, 1).toUpperCase() ?? "?"}
      >
        {badge}
      </SportingHudPortrait>
      <div className="gladiator-card__copy">
        {children}
        <div className="gladiator-card__stripes" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
    </>
  );
  return (
    <article className="gladiator-card" aria-label={label}>
      <SportingHudRail label="GLADIATOR" className="gladiator-card__rail" />
      {to ? (
        <Link className="gladiator-card__face" to={to} aria-label={`${label}, Athlete Passport`}>
          {face}
        </Link>
      ) : (
        <div className="gladiator-card__face">{face}</div>
      )}
      {foot ? <div className="gladiator-card__actions">{foot}</div> : null}
    </article>
  );
}
