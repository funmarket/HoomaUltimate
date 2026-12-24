import type { TeamLineupView, TeamRosterPlayer } from "../api";
import {
  defaultFormation,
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

/** The pitch component reads roster-shaped players; participants map onto it without a second pitch. */
export function asRoster(participants: readonly TeamGameParticipantView[]): TeamRosterPlayer[] {
  return participants.map((participant) => ({
    id: participant.id,
    userId: participant.user.id,
    joinedAt: "",
    user: { presentation: participant.user.presentation },
  }));
}

export function asLineup(
  formation: NonNullable<TeamGameSideView["formation"]> | TeamGameDraft,
  published: boolean,
  format: string,
): TeamLineupView {
  return {
    id: "game-formation",
    name: formation.name,
    formation: formation.formation,
    matchFormat: format,
    published,
    isCurrent: true,
    slots: formation.slots.map((slot, index) => ({
      teamPlayerId: slot.participantId,
      position: slot.position,
      x: slot.x,
      y: slot.y,
      isStarter: true,
      sortOrder: index,
    })),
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
  const formation = defaultFormation(format);
  return {
    name,
    formation,
    slots: presetSlots(formation, format).map((slot) => ({ ...slot, participantId: null })),
    bench: [],
  };
}

/** Another shape keeps the chosen starters, in order. */
export function withFormation(
  draft: TeamGameDraft,
  choice: string,
  format: FootballFormat,
): TeamGameDraft {
  return {
    ...draft,
    formation: choice === "CUSTOM" ? defaultFormation(format) : choice,
    slots: presetSlots(choice, format).map((slot, index) => ({
      ...slot,
      participantId: draft.slots[index]?.participantId ?? null,
    })),
  };
}
