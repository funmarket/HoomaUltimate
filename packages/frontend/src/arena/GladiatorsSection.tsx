import { useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaChallenge, ArenaEnrollment } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { sportLabel } from "../athletes/sports";
import { ArenaEnrollmentPanel } from "./ArenaEnrollmentPanel";
import { AthleteList, CHALLENGE_SPORTS, type WhistleWindow } from "./AthleteList";
import { useArenaForm } from "./use-arena-form";
import "../training/training-list.css";
import "./athlete-card.css";

/** Your own card, then the athletes who chose to be shown. */
export function GladiatorsSection({
  me,
  onSent,
  onOpen,
  Whistle,
}: {
  readonly me: MeResponse | null;
  readonly onSent: (challenge: ArenaChallenge) => void;
  readonly onOpen: (challenge: ArenaChallenge) => void;
  readonly Whistle?: WhistleWindow | undefined;
}) {
  const [mine, setMine] = useState<ArenaEnrollment | null>(null);
  const [sport, setSport] = useState<AthletesSport | null>(null);
  const { begin, form } = useArenaForm(onSent, onOpen);
  return (
    <>
      {form}
      {me ? <ArenaEnrollmentPanel presentation={me.presentation} onLoaded={setMine} /> : null}
      <section className="training-list" aria-labelledby="gladiators-title">
        <h2 id="gladiators-title">Athletes</h2>
        <div className="athlete-filter" role="group" aria-label="Sport">
          {[null, ...CHALLENGE_SPORTS].map((value) => (
            <button
              key={value ?? "ALL"}
              type="button"
              className="hooma-touch-action hooma-touch-action--selection"
              aria-pressed={sport === value}
              onClick={() => setSport(value)}
            >
              {value ? sportLabel(value) : "All"}
            </button>
          ))}
        </div>
        <AthleteList
          me={me}
          sport={sport}
          mySports={mine?.sports ?? null}
          address="/gamers?section=gladiators"
          empty={
            sport
              ? `No one shown for ${sportLabel(sport)} yet.`
              : mine?.shown
                ? "You are the first one here."
                : me
                  ? "No athletes here yet. Show yourself to be the first."
                  : "No athletes here yet."
          }
          begin={begin}
          Whistle={Whistle}
        />
      </section>
    </>
  );
}
