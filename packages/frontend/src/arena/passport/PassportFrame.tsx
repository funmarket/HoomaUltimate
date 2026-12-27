import { useState, type ReactNode } from "react";
import { Share } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { HoomaBackButton } from "@hooma/ui/shell";
import type { ArenaPassport } from "@hooma/contracts/arena-passport";
import { countryName } from "../../athletes/directory/country-names";
import { sportLabel } from "../../athletes/sports";
import { canPopAppHistory } from "../../navigation/back-history";
import { arenaPath } from "../arena-path";
import { athleteName } from "../athlete-name";
import { PassportPicture } from "./PassportPicture";
import "./passport.css";
import "./passport-foot.css";

/** The red band with ARENA on it, the way back, and the share button. */
function PassportBar({ passport }: { readonly passport?: ArenaPassport }) {
  const navigate = useNavigate();
  const [notice, setNotice] = useState("");

  async function share(athlete: ArenaPassport) {
    const url = new URL(arenaPath.athlete(athlete.username), window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ title: athleteName(athlete), url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice("Link copied.");
      }
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setNotice(url);
    }
  }

  return (
    <header className="passport__bar">
      <HoomaBackButton
        label="Go back"
        onClick={() =>
          canPopAppHistory(window.history.state?.idx)
            ? navigate(-1)
            : navigate(arenaPath.gladiators(), { replace: true })
        }
      />
      <span className="passport__wordmark">ARENA</span>
      {passport ? (
        <button
          type="button"
          className="passport__share"
          aria-label="Share this Passport"
          onClick={() => void share(passport)}
        >
          <Share aria-hidden="true" size={22} />
        </button>
      ) : null}
      {notice ? (
        <p className="passport__notice" role="status">
          {notice}
        </p>
      ) : null}
    </header>
  );
}

/** The top of a Passport as in the approved picture, its parts, and the buttons that stay below. */
export function PassportFrame({
  passport,
  share = false,
  photoControls,
  foot,
  children,
}: {
  readonly passport: ArenaPassport;
  readonly share?: boolean;
  readonly photoControls?: ReactNode;
  readonly foot: ReactNode;
  readonly children: ReactNode;
}) {
  const name = athleteName(passport);
  const where = [passport.city, countryName(passport.country)].filter(Boolean).join(", ");
  const does = [passport.sports.map(sportLabel).join(" · "), passport.disciplines.join(" / ")];
  return (
    <article className="passport" aria-label={`${name}, Athlete Passport`}>
      <div className="passport__hero">
        <div className="passport__photo" aria-hidden="true">
          <PassportPicture
            src={passport.photoUrl}
            fallback={<span>{passport.displayName.slice(0, 1).toUpperCase()}</span>}
          />
        </div>
        <PassportBar {...(share ? { passport } : {})} />
        <div className="passport__identity">
          <h1 dir="auto">{name}</h1>
          <p className="passport__does" dir="auto">
            {does.filter(Boolean).join(" · ")}
          </p>
          {passport.openToOpportunities ? (
            <p className="passport__open" dir="auto">
              Open to opportunities
              {where ? <span>· {where}</span> : null}
            </p>
          ) : where ? (
            <p dir="auto">{where}</p>
          ) : null}
          {photoControls}
        </div>
      </div>
      <div className="passport__body">{children}</div>
      {foot ? <footer className="passport__foot">{foot}</footer> : null}
    </article>
  );
}

/** The same page while there is no Passport to show. */
export function PassportMessage({
  loading = false,
  title,
  text,
  action,
}: {
  readonly loading?: boolean;
  readonly title?: string;
  readonly text?: string;
  readonly action?: { readonly label: string; readonly act: () => void };
}) {
  return (
    <div className="passport">
      <PassportBar />
      <div className="passport__message">
        {loading ? <p role="status">Loading Passport…</p> : null}
        {title ? <h1>{title}</h1> : null}
        {text ? <p role="status">{text}</p> : null}
        {action ? (
          <button
            type="button"
            className="passport-action passport-action--lead"
            onClick={action.act}
          >
            {action.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}
