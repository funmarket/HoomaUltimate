import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import "../arena-parts.css";
import { arenaPath } from "../arena-path";
import { useArena } from "../arena-context";
import { GoSoloForm } from "./GoSoloForm";

/** The one way in to a solo live; a guest signs in first and comes back to it. */
export function GoSoloButton({ returnTo }: { readonly returnTo: string }) {
  const { me } = useArena();
  const { authenticationHref } = useHoomaFrontend();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const words = (
    <>
      <span className="arena-helmet" aria-hidden="true" />
      GO SOLO LIVE
    </>
  );
  return (
    <div className="arena-actions">
      {me ? (
        <button type="button" className="arena-cta" onClick={() => setOpen(true)}>
          {words}
        </button>
      ) : (
        <a className="arena-cta" href={authenticationHref(returnTo) ?? undefined}>
          {words}
        </a>
      )}
      {open ? (
        <GoSoloForm
          onClose={() => setOpen(false)}
          onDone={(live) => {
            setOpen(false);
            void navigate(arenaPath.liveTraining(live.id));
          }}
        />
      ) : null}
    </div>
  );
}
