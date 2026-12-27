import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import { useDismissibleLayer } from "../../navigation/dismissible-layers";
import { arenaPath } from "../arena-path";
import { athleteName } from "../athlete-name";
import { GladiatorCard } from "../gladiators/GladiatorCard";
import type { AthleteAction } from "../use-athlete-actions";

type Actions = {
  readonly challenge: AthleteAction | null;
  readonly whistle: AthleteAction | null;
};

/** The way from a Passport to the athlete's Gladiator card, where the challenges are. */
export function PassportGladiatorCard({
  athlete,
  actions,
}: {
  readonly athlete: ArenaAthlete;
  readonly actions: Actions;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // The card closes first, so what a button opens is not left behind it.
  const after = (action: AthleteAction | null) =>
    action && {
      ...action,
      act: () => {
        close();
        action.act();
      },
    };
  return (
    <>
      <button
        type="button"
        className="passport-action passport-action--lead"
        onClick={() => setOpen(true)}
      >
        <span className="passport-action__helmet" aria-hidden="true" />
        Gladiator Card
      </button>
      {open ? (
        <CardWindow label={athleteName(athlete)} onClose={close}>
          <GladiatorCard
            athlete={athlete}
            passportHref={arenaPath.athlete(athlete.username)}
            here
            actions={{ challenge: after(actions.challenge), whistle: after(actions.whistle) }}
          />
        </CardWindow>
      ) : null}
    </>
  );
}

function CardWindow({
  label,
  onClose,
  children,
}: {
  readonly label: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useDismissibleLayer(onClose);
  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.open = true;
  }, []);
  return (
    <dialog
      ref={dialog}
      className="passport-card-window"
      aria-label={`${label}, Gladiator Card`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <button
        type="button"
        className="passport-card-window__close"
        aria-label="Close Gladiator Card"
        onClick={onClose}
      >
        <X aria-hidden="true" size={22} />
      </button>
      {children}
    </dialog>
  );
}
