import {
  FORMATION_PRESETS,
  defaultPreset,
  type FormationPreset,
} from "../formation/formation-presets";
import {
  matchSize,
  presetSlots,
  type FootballFormat,
  type PositionRole,
} from "./team-formation-presets";
import type { TeamGameParticipantView, TeamGameSideView } from "./team-game-api";

/** One side's match formation while a manager edits it. */
export type TeamGameDraft = {
  name: string;
  formation: string;
  slots: Array<{
    participantId: string | null;
    position: PositionRole;
    x: number;
    y: number;
    sortOrder: number;
  }>;
  bench: string[];
};

export function participantName(participant: TeamGameParticipantView, fallback: string): string {
  return (
    participant.user.presentation?.displayName ??
    participant.user.presentation?.username ??
    fallback
  );
}

/** The numbers a preset is saved under: "classic-1-2-1" is the shape 1-2-1. */
export function shapeCode(preset: FormationPreset): string {
  return preset.id.replace("classic-", "");
}

/** Slots of a shape from the shared list, or of the custom layout. */
function shapeSlots(choice: string, format: FootballFormat): TeamGameDraft["slots"] {
  const preset = FORMATION_PRESETS[format].find((candidate) => shapeCode(candidate) === choice);
  return (preset?.slots ?? presetSlots(choice, format)).map(({ position, x, y }, index) => ({
    participantId: null,
    position,
    x,
    y,
    sortOrder: index,
  }));
}

/** A player chosen for a spot leaves the bench. */
export function withStarter(
  draft: TeamGameDraft,
  index: number,
  participantId: string | null,
): TeamGameDraft {
  return {
    ...draft,
    slots: draft.slots.map((slot, slotIndex) =>
      slotIndex === index ? { ...slot, participantId } : slot,
    ),
    bench: draft.bench.filter((id) => id !== participantId),
  };
}

export function draftFrom(
  side: TeamGameSideView,
  format: FootballFormat,
  name: string,
): TeamGameDraft {
  if (side.formation)
    return {
      name: side.formation.name,
      formation: side.formation.formation,
      slots: side.formation.slots.map((slot, index) => ({
        participantId: slot.participantId,
        position: slot.position as PositionRole,
        x: slot.x,
        y: slot.y,
        sortOrder: index,
      })),
      bench: side.formation.bench.map((entry) => entry.participantId),
    };
  const formation = shapeCode(defaultPreset(format));
  return {
    name,
    formation,
    slots: shapeSlots(formation, format),
    bench: [],
  };
}

/** The draft as this match can use it: its own size, and only players still in the squad. */
export function fitDraft(
  draft: TeamGameDraft,
  format: FootballFormat,
  participantIds: ReadonlySet<string>,
): TeamGameDraft {
  const size = matchSize(format);
  const sized =
    draft.slots.length === size
      ? draft
      : withFormation(draft, shapeCode(defaultPreset(format)), format);
  const left = draft.slots.slice(size).flatMap(({ participantId }) => participantId ?? []);
  return {
    ...sized,
    slots: sized.slots.map((slot) =>
      slot.participantId && !participantIds.has(slot.participantId)
        ? { ...slot, participantId: null }
        : slot,
    ),
    bench: [...sized.bench, ...left].filter((id) => participantIds.has(id)),
  };
}

/** The picker's choice for a draft; the custom layout is saved under a numbered shape. */
export function shapeOf(draft: TeamGameDraft, format: FootballFormat): string {
  const custom = shapeSlots("CUSTOM", format).every((spot, index) => {
    const slot = draft.slots[index];
    return slot?.x === spot.x && slot.y === spot.y;
  });
  return custom ? "CUSTOM" : draft.formation;
}

/** Another shape keeps the chosen starters, in order. */
export function withFormation(
  draft: TeamGameDraft,
  choice: string,
  format: FootballFormat,
): TeamGameDraft {
  return {
    ...draft,
    formation: choice === "CUSTOM" ? shapeCode(defaultPreset(format)) : choice,
    slots: shapeSlots(choice, format).map((slot, index) => ({
      ...slot,
      participantId: draft.slots[index]?.participantId ?? null,
    })),
  };
}
