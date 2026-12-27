import type { ArenaEnrollment } from "@hooma/contracts/arena";
import type { ArenaPassportUpdate } from "@hooma/contracts/arena-passport";
import { sportLabel } from "../../athletes/sports";
import { PlaySwitch } from "../../events/PlaySwitch";

/** Who can see the Passport: publishing it, and linking it with the Gladiator card. Both start off. */
export function PassportVisibility({
  published,
  cardLinked,
  hasSport,
  busy,
  onChange,
}: {
  readonly published: boolean;
  readonly cardLinked: boolean;
  readonly hasSport: boolean;
  readonly busy: boolean;
  readonly onChange: (input: ArenaPassportUpdate, success: string) => void;
}) {
  return (
    <section className="passport__card" aria-label="Who can see it">
      <h2>Who can see it</h2>
      <PlaySwitch
        name="published"
        label="Publish my Athlete Passport"
        help={
          published
            ? "On. Everyone can open it and find you under Athletes."
            : hasSport
              ? "Off. Only you can open it."
              : "Choose a sport in Edit Passport first."
        }
        checked={published}
        disabled={busy || !(published || hasSport)}
        onChange={(on) =>
          onChange(
            { published: on },
            on ? "Your Passport is published." : "Only you see your Passport now.",
          )
        }
      />
      <PlaySwitch
        name="cardLinked"
        label="Link it from my Gladiator card"
        help={
          !published
            ? "Publish your Passport first."
            : cardLinked
              ? "On. Your card and your Passport open each other."
              : "Off. Your card does not open your Passport."
        }
        checked={cardLinked}
        disabled={busy || !published}
        onChange={(on) =>
          onChange({ cardLinked: on }, on ? "Your card is linked." : "Your card is not linked.")
        }
      />
    </section>
  );
}

/** The athlete's place in Arena, which is separate from the Passport. */
export function PassportArena({
  enrollment,
  busy,
  onChoose,
  onShow,
  onLeave,
}: {
  readonly enrollment: ArenaEnrollment;
  readonly busy: boolean;
  readonly onChoose: () => void;
  readonly onShow: (shown: boolean) => void;
  readonly onLeave: () => void;
}) {
  return (
    <section className="passport__card" aria-label="My Arena">
      <h2>My Arena</h2>
      {enrollment.enrolled ? (
        <>
          <button type="button" className="passport__edit" onClick={onChoose}>
            Change my sports
          </button>
          <p className="passport__hint">{enrollment.sports.map(sportLabel).join(" · ")}</p>
          <PlaySwitch
            name="shown"
            label="Show me in Arena"
            help={
              enrollment.shown
                ? "On. Everyone can see your Gladiator card."
                : "Off. Only people who know your username can challenge you."
            }
            checked={enrollment.shown}
            disabled={busy}
            onChange={onShow}
          />
          <button type="button" className="passport__add" disabled={busy} onClick={onLeave}>
            Leave Arena
          </button>
        </>
      ) : (
        <>
          <p className="passport__hint">Join Arena to get a Gladiator card and take challenges.</p>
          <button type="button" className="passport__add" disabled={busy} onClick={onChoose}>
            Join Arena
          </button>
        </>
      )}
    </section>
  );
}
