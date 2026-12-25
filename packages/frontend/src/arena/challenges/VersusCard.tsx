import type { ReactNode } from "react";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import { UserAvatar } from "@hooma/ui/media";
import { useHoomaFrontend } from "../../context";
import { resolveCanonicalUserPhotoUrl } from "../../user-photo";
import { athleteName } from "../athlete-name";
import "./versus-card.css";

type Side = Omit<ArenaAthlete, "sports">;

/** One challenge: what was agreed, the two athletes facing each other, and how it ended. */
export function VersusCard({
  agreed,
  status,
  challenger,
  challenged,
  result,
  children,
}: {
  readonly agreed: string;
  readonly status: string;
  /** Who asked; always the first of the two. */
  readonly challenger: Side;
  readonly challenged: Side;
  readonly result?: string | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <article
      className="versus-card"
      aria-label={`${agreed}: ${athleteName(challenger)} against ${athleteName(challenged)}`}
    >
      <header>
        <h3>{agreed}</h3>
        <span>{status}</span>
      </header>
      <div className="versus-card__sides">
        <VersusSide side={challenger} />
        <b aria-hidden="true">VS</b>
        <VersusSide side={challenged} />
      </div>
      {result ? <p className="versus-card__result">{result}</p> : null}
      {children}
    </article>
  );
}

function VersusSide({ side }: { readonly side: Side }) {
  const { transport } = useHoomaFrontend();
  return (
    <div className="versus-card__side">
      <span className="versus-card__photo" aria-hidden="true">
        <UserAvatar
          src={resolveCanonicalUserPhotoUrl(side.photoUrl, transport.baseUrl)}
          displayName={side.displayName}
        />
      </span>
      <strong dir="auto">{athleteName(side)}</strong>
      <small>@{side.username}</small>
    </div>
  );
}
