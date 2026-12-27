import { useState } from "react";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import { GladiatorSheet } from "../gladiators/GladiatorSheet";
import type { AthleteActions } from "../use-athlete-actions";

/** The way from a Passport to the athlete's Gladiator card, where the challenges are. */
export function PassportGladiatorCard({
  athlete,
  actions,
}: {
  readonly athlete: ArenaAthlete;
  readonly actions: AthleteActions;
}) {
  const [open, setOpen] = useState(false);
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
        <GladiatorSheet
          athlete={athlete}
          actions={actions}
          passportHref={null}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
