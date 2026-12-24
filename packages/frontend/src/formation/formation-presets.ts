import type { FootballFormatInput, TEAM_POSITION_ROLES } from "@hooma/contracts";

type PositionRole = (typeof TEAM_POSITION_ROLES)[number];
type SlotTemplate = {
  position: PositionRole;
  x: number;
  y: number;
};
export type FormationPreset = {
  id: string;
  label: string;
  slots: SlotTemplate[];
};

function spreadPositions(count: number): number[] {
  if (count === 1) return [50];
  const left = count >= 4 ? 15 : 20;
  const right = 100 - left;
  return Array.from({ length: count }, (_, index) => left + ((right - left) * index) / (count - 1));
}

function makeLine(y: number, positions: PositionRole[]): SlotTemplate[] {
  return positions.map((position, index) => ({
    position,
    x: spreadPositions(positions.length)[index] ?? 50,
    y,
  }));
}

function makePreset(
  id: string,
  label: string,
  lines: ReadonlyArray<{ y: number; positions: PositionRole[] }>,
): FormationPreset {
  return {
    id,
    label,
    slots: [
      { position: "GK", x: 50, y: 91 },
      ...lines.flatMap((line) => makeLine(line.y, line.positions)),
    ],
  };
}

function explicitPreset(id: string, label: string, slots: SlotTemplate[]): FormationPreset {
  return { id, label, slots };
}

/** The formations a manager picks from, for Play games and Team matches alike. */
export const FORMATION_PRESETS: Record<FootballFormatInput, FormationPreset[]> = {
  FIVE_V_FIVE: [
    explicitPreset("classic-1-2-1", "Classic 1 - 2 - 1", [
      { position: "GK", x: 50, y: 88 },
      { position: "CB", x: 50, y: 66 },
      { position: "W", x: 24, y: 40 },
      { position: "W", x: 76, y: 40 },
      { position: "ST", x: 50, y: 15 },
    ]),
    makePreset("2-1-1", "2 - 1 - 1", [
      { y: 68, positions: ["CB", "CB"] },
      { y: 43, positions: ["CM"] },
      { y: 17, positions: ["ST"] },
    ]),
    makePreset("2-2", "2 - 2", [
      { y: 66, positions: ["CB", "CB"] },
      { y: 24, positions: ["W", "ST"] },
    ]),
  ],
  SIX_V_SIX: [
    makePreset("2-2-1", "2 - 2 - 1", [
      { y: 69, positions: ["CB", "CB"] },
      { y: 44, positions: ["CM", "CM"] },
      { y: 18, positions: ["ST"] },
    ]),
    makePreset("1-2-2", "1 - 2 - 2", [
      { y: 69, positions: ["CB"] },
      { y: 45, positions: ["CM", "CM"] },
      { y: 19, positions: ["W", "ST"] },
    ]),
    makePreset("2-1-2", "2 - 1 - 2", [
      { y: 69, positions: ["CB", "CB"] },
      { y: 45, positions: ["CM"] },
      { y: 19, positions: ["W", "ST"] },
    ]),
  ],
  SEVEN_V_SEVEN: [
    explicitPreset("classic-3-1-2", "Classic 3 - 1 - 2", [
      { position: "GK", x: 50, y: 90 },
      { position: "CB", x: 50, y: 70 },
      { position: "FB", x: 20, y: 60 },
      { position: "FB", x: 80, y: 60 },
      { position: "CM", x: 50, y: 42 },
      { position: "W", x: 25, y: 20 },
      { position: "W", x: 75, y: 20 },
    ]),
    makePreset("2-3-1", "2 - 3 - 1", [
      { y: 70, positions: ["CB", "CB"] },
      { y: 45, positions: ["W", "CM", "W"] },
      { y: 18, positions: ["ST"] },
    ]),
    makePreset("3-2-1", "3 - 2 - 1", [
      { y: 70, positions: ["FB", "CB", "FB"] },
      { y: 43, positions: ["CM", "CM"] },
      { y: 18, positions: ["ST"] },
    ]),
    makePreset("2-2-2", "2 - 2 - 2", [
      { y: 70, positions: ["CB", "CB"] },
      { y: 45, positions: ["CM", "CM"] },
      { y: 19, positions: ["W", "ST"] },
    ]),
  ],
  EIGHT_V_EIGHT: [
    makePreset("3-3-1", "3 - 3 - 1", [
      { y: 71, positions: ["FB", "CB", "FB"] },
      { y: 45, positions: ["CM", "DM", "CM"] },
      { y: 18, positions: ["ST"] },
    ]),
    makePreset("2-3-2", "2 - 3 - 2", [
      { y: 71, positions: ["CB", "CB"] },
      { y: 46, positions: ["W", "CM", "W"] },
      { y: 19, positions: ["ST", "ST"] },
    ]),
    makePreset("3-2-2", "3 - 2 - 2", [
      { y: 71, positions: ["FB", "CB", "FB"] },
      { y: 45, positions: ["CM", "CM"] },
      { y: 19, positions: ["W", "ST"] },
    ]),
  ],
  NINE_V_NINE: [
    makePreset("3-3-2", "3 - 3 - 2", [
      { y: 72, positions: ["FB", "CB", "FB"] },
      { y: 47, positions: ["CM", "DM", "CM"] },
      { y: 20, positions: ["ST", "ST"] },
    ]),
    makePreset("3-2-3", "3 - 2 - 3", [
      { y: 72, positions: ["FB", "CB", "FB"] },
      { y: 48, positions: ["CM", "CM"] },
      { y: 20, positions: ["W", "ST", "W"] },
    ]),
    makePreset("2-3-3", "2 - 3 - 3", [
      { y: 72, positions: ["CB", "CB"] },
      { y: 48, positions: ["CM", "DM", "CM"] },
      { y: 20, positions: ["W", "ST", "W"] },
    ]),
  ],
  TEN_V_TEN: [
    makePreset("3-4-2", "3 - 4 - 2", [
      { y: 73, positions: ["FB", "CB", "FB"] },
      { y: 49, positions: ["W", "CM", "CM", "W"] },
      { y: 21, positions: ["ST", "ST"] },
    ]),
    makePreset("4-3-2", "4 - 3 - 2", [
      { y: 73, positions: ["FB", "CB", "CB", "FB"] },
      { y: 48, positions: ["CM", "DM", "CM"] },
      { y: 21, positions: ["ST", "ST"] },
    ]),
    makePreset("3-3-3", "3 - 3 - 3", [
      { y: 73, positions: ["FB", "CB", "FB"] },
      { y: 48, positions: ["CM", "DM", "CM"] },
      { y: 21, positions: ["W", "ST", "W"] },
    ]),
  ],
  ELEVEN_V_ELEVEN: [
    explicitPreset("classic-4-1-2-3", "Classic 4 - 1 - 2 - 3", [
      { position: "GK", x: 50, y: 92 },
      { position: "FB", x: 14, y: 72 },
      { position: "CB", x: 38, y: 78 },
      { position: "CB", x: 62, y: 78 },
      { position: "FB", x: 86, y: 72 },
      { position: "DM", x: 50, y: 58 },
      { position: "CM", x: 30, y: 43 },
      { position: "CM", x: 70, y: 43 },
      { position: "W", x: 18, y: 20 },
      { position: "ST", x: 50, y: 12 },
      { position: "W", x: 82, y: 20 },
    ]),
    makePreset("4-3-3", "4 - 3 - 3", [
      { y: 74, positions: ["FB", "CB", "CB", "FB"] },
      { y: 49, positions: ["CM", "DM", "CM"] },
      { y: 21, positions: ["W", "ST", "W"] },
    ]),
    makePreset("4-4-2", "4 - 4 - 2", [
      { y: 74, positions: ["FB", "CB", "CB", "FB"] },
      { y: 49, positions: ["W", "CM", "CM", "W"] },
      { y: 21, positions: ["ST", "ST"] },
    ]),
    makePreset("4-2-3-1", "4 - 2 - 3 - 1", [
      { y: 76, positions: ["FB", "CB", "CB", "FB"] },
      { y: 58, positions: ["DM", "DM"] },
      { y: 37, positions: ["W", "AM", "W"] },
      { y: 17, positions: ["ST"] },
    ]),
    makePreset("3-5-2", "3 - 5 - 2", [
      { y: 74, positions: ["CB", "CB", "CB"] },
      { y: 49, positions: ["WB", "CM", "DM", "CM", "WB"] },
      { y: 21, positions: ["ST", "ST"] },
    ]),
  ],
};

export function defaultPreset(format: FootballFormatInput): FormationPreset {
  const preset = FORMATION_PRESETS[format][0];
  if (!preset) throw new Error(`Missing formation preset for ${format}`);
  return preset;
}
