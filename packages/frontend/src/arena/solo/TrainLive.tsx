import { Link } from "react-router-dom";
import "../arena-parts.css";
import { arenaPath } from "../arena-path";
import { useArena } from "../arena-context";
import { GoSoloButton } from "./GoSoloButton";
import { SoloRow } from "./SoloRow";
import { SOLO_KIND } from "./solo-text";
import { useOwnSolo } from "./use-solo";

/** Beneath Train: share your own live, or see who is training. */
export function TrainLive() {
  const { me } = useArena();
  const own = useOwnSolo(me?.id ?? null);
  return (
    <section aria-label="Live">
      <header className="arena-head arena-canvas">
        <h2>Live</h2>
      </header>
      {own ? (
        <ul className="arena-rows gladiator-tones">
          <SoloRow live={own} detail={`You are live · ${SOLO_KIND[own.kind]}`}>
            <Link
              className="arena-cta"
              aria-label={`Open ${own.name}`}
              to={arenaPath.liveTraining(own.id)}
            >
              Open
            </Link>
          </SoloRow>
        </ul>
      ) : (
        <>
          <p className="arena-canvas arena-note">
            <b>Share your live</b>
            <br />
            <span>Train, teach or give advice. Paste your YouTube or Twitch link.</span>
          </p>
          <GoSoloButton returnTo={arenaPath.training()} />
        </>
      )}
      <p className="arena-canvas arena-note">Everyone can watch it in LIVE.</p>
      <p className="arena-canvas arena-note">
        <Link className="arena-link" to={arenaPath.liveTraining()}>
          See who is training live
        </Link>
      </p>
    </section>
  );
}
