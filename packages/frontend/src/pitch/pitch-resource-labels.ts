import type { PitchResourceEnvironment, PitchResourceSurfaceType } from "@hooma/contracts/pitch";
import {
  FOOTBALL_FORMATS,
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  type FootballFormatInput,
} from "@hooma/contracts";

/** Pitch presents football formats as "NvN"; the format values themselves are canonical. */
export const PITCH_FORMAT_OPTIONS: readonly (readonly [FootballFormatInput, string])[] =
  FOOTBALL_FORMATS.map(
    (format) =>
      [
        format,
        `${FOOTBALL_FORMAT_PLAYER_COUNTS[format]}v${FOOTBALL_FORMAT_PLAYER_COUNTS[format]}`,
      ] as const,
  );

export const PITCH_SURFACE_OPTIONS: readonly (readonly [PitchResourceSurfaceType, string])[] = [
  ["ARTIFICIAL_TURF", "Artificial turf"],
  ["NATURAL_GRASS", "Natural grass"],
  ["HARD_SURFACE", "Hard surface"],
  ["OTHER", "Other surface"],
];

export const PITCH_ENVIRONMENT_OPTIONS: readonly (readonly [PitchResourceEnvironment, string])[] = [
  ["OUTDOOR", "Outdoor"],
  ["INDOOR", "Indoor"],
  ["COVERED", "Covered"],
];

function labelFor<T extends string>(options: readonly (readonly [T, string])[], value: string) {
  return options.find(([key]) => key === value)?.[1] ?? value;
}

export const pitchFormatLabel = (value: string) => labelFor(PITCH_FORMAT_OPTIONS, value);
export const pitchSurfaceLabel = (value: string) => labelFor(PITCH_SURFACE_OPTIONS, value);
export const pitchEnvironmentLabel = (value: string) => labelFor(PITCH_ENVIRONMENT_OPTIONS, value);
