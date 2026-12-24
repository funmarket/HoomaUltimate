import { useRef, type ReactNode } from "react";
import { PlayerPortrait, type FormationPlayer } from "./PlayerPortrait";
import "./formation-pitch.css";

export type FormationPitchSlot = {
  readonly id: string;
  readonly position: string;
  readonly x: number;
  readonly y: number;
  readonly playerId: string | null;
};

/** Lets the viewer change the players on the pitch itself. */
export type FormationPicker<Slot> = {
  readonly selectLabel: (slot: Slot) => string;
  /** Names a tap button beside a list that stays visible. Without it the player itself is the list. */
  readonly tapLabel?: ((slot: Slot) => string) | undefined;
  /** Players already placed; they stay listed but cannot be chosen twice. */
  readonly taken: ReadonlySet<string>;
  readonly onPick: (slot: Slot, playerId: string | null) => void;
};

/** The stadium with one side's players on it, shared by Play and Team matches. */
export function FormationPitch<Slot extends FormationPitchSlot>({
  slots,
  players,
  picker,
  artwork = false,
  children,
}: {
  readonly slots: readonly Slot[];
  readonly players: ReadonlyMap<string, FormationPlayer>;
  readonly picker?: FormationPicker<Slot> | undefined;
  /** The stadium picture Team lineups use, instead of the drawn pitch. */
  readonly artwork?: boolean;
  /** Shown over the pitch, for example while there is no lineup. */
  readonly children?: ReactNode;
}) {
  return (
    <div className={artwork ? "formation-pitch--artwork" : "formation-pitch--stadium"}>
      {artwork ? null : (
        <>
          <div className="formation-pitch__lights" aria-hidden="true" />
          <div className="formation-pitch__surface">
            <PitchMarkings />
          </div>
        </>
      )}
      <div className="formation-pitch__players">
        {slots.map((slot) => (
          <PitchSlot
            key={slot.id}
            slot={slot}
            players={players}
            picker={picker}
            room={artwork ? roomFor(slot, slots) : null}
          />
        ))}
      </div>
      {children}
    </div>
  );
}

function PitchSlot<Slot extends FormationPitchSlot>({
  slot,
  players,
  picker,
  room,
}: {
  readonly slot: Slot;
  readonly players: ReadonlyMap<string, FormationPlayer>;
  readonly picker: FormationPicker<Slot> | undefined;
  /** The width this position may use, as a share of the pitch. */
  readonly room: number | null;
}) {
  const select = useRef<HTMLSelectElement>(null);
  const player = slot.playerId ? players.get(slot.playerId) : undefined;
  const marker = (
    <>
      <span className="formation-slot__marker--game">
        {player ? <PlayerPortrait player={player} /> : slot.position}
        {player ? <span className="formation-slot__position">{slot.position}</span> : null}
      </span>
      {player ? <span className="formation-slot__name">{nameLines(player.name)}</span> : null}
    </>
  );
  const list = picker ? (
    <select
      ref={select}
      className={picker.tapLabel ? "formation-slot__select" : "formation-slot__picker"}
      aria-label={picker.selectLabel(slot)}
      value={slot.playerId ?? ""}
      onChange={(event) => picker.onPick(slot, event.target.value || null)}
    >
      <option value="">—</option>
      {[...players].map(([id, candidate]) => (
        <option value={id} key={id} disabled={picker.taken.has(id) && id !== slot.playerId}>
          {candidate.name}
        </option>
      ))}
    </select>
  ) : null;
  return (
    <div
      className="formation-slot--game"
      data-assigned={Boolean(player)}
      style={{
        left: `${slot.x}%`,
        top: `${slot.y}%`,
        ...(room === null ? {} : { maxWidth: `${room}%` }),
      }}
    >
      {picker?.tapLabel ? (
        <button
          className="formation-slot__tap-target"
          type="button"
          onClick={() => openPicker(select.current)}
          aria-label={picker.tapLabel(slot)}
        >
          {marker}
        </button>
      ) : (
        <div className="formation-slot__tap-target">{marker}</div>
      )}
      {list}
    </div>
  );
}

/** Positions closer than this down the pitch stand side by side and share its width. */
const SAME_LINE = 12;

function roomFor(slot: FormationPitchSlot, slots: readonly FormationPitchSlot[]): number | null {
  const gaps = slots
    .filter((other) => other.x !== slot.x && Math.abs(other.y - slot.y) < SAME_LINE)
    .map((other) => Math.abs(other.x - slot.x));
  return gaps.length ? Math.min(...gaps) : null;
}

/** First name, then the rest: a narrow position stacks them instead of cutting both short. */
function nameLines(name: string): ReactNode {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? (
    <>
      <bdi>{first}</bdi> <bdi>{rest.join(" ")}</bdi>
    </>
  ) : (
    <bdi>{first}</bdi>
  );
}

function openPicker(select: HTMLSelectElement | null) {
  if (!select) return;
  const picker = select as HTMLSelectElement & { showPicker?: () => void };
  try {
    if (picker.showPicker) {
      picker.showPicker();
    } else {
      select.focus();
      select.click();
    }
  } catch {
    select.focus();
  }
}

function PitchMarkings() {
  return (
    <div className="formation-pitch__markings" aria-hidden="true">
      <span className="formation-field-boundary" />
      <span className="formation-field-half" />
      <span className="formation-field-circle" />
      <span className="formation-field-center-dot" />
      <span className="formation-field-box formation-field-box--top" />
      <span className="formation-field-six formation-field-six--top" />
      <span className="formation-field-spot formation-field-spot--top" />
      <span className="formation-field-box formation-field-box--bottom" />
      <span className="formation-field-six formation-field-six--bottom" />
      <span className="formation-field-spot formation-field-spot--bottom" />
      <span className="formation-goal formation-goal--top" />
      <span className="formation-goal formation-goal--bottom" />
    </div>
  );
}
