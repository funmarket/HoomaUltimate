import {
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  type TEAM_POSITION_ROLES,
  type TeamLineupInput,
} from "@hooma/contracts";

export type FootballFormat = TeamLineupInput["matchFormat"];
export type PositionRole = (typeof TEAM_POSITION_ROLES)[number];
export type PresetSlot = {
  position: PositionRole;
  x: number;
  y: number;
  isStarter: boolean;
  sortOrder: number;
};

export const FORMATIONS: Record<FootballFormat, string[]> = {
  FIVE_V_FIVE: ["1-2-1", "2-1-1", "2-2", "CUSTOM"],
  SIX_V_SIX: ["2-2-1", "1-3-1", "2-1-2", "CUSTOM"],
  SEVEN_V_SEVEN: ["2-3-1", "3-2-1", "2-2-2", "CUSTOM"],
  EIGHT_V_EIGHT: ["3-3-1", "2-3-2", "3-2-2", "CUSTOM"],
  NINE_V_NINE: ["3-3-2", "4-3-1", "3-4-1", "CUSTOM"],
  TEN_V_TEN: ["3-4-2", "4-3-2", "3-3-3", "CUSTOM"],
  ELEVEN_V_ELEVEN: ["4-3-3", "4-4-2", "4-2-3-1", "3-5-2", "3-4-3", "CUSTOM"],
};

export function matchSize(format: FootballFormat): number {
  return FOOTBALL_FORMAT_PLAYER_COUNTS[format];
}

export function defaultFormation(format: FootballFormat): string {
  return FORMATIONS[format][0] ?? "CUSTOM";
}

export function formationFitsFormat(formation: string, format: FootballFormat): boolean {
  if (!/^\d+(?:-\d+){1,4}$/.test(formation)) return false;
  const outfield = formation
    .split("-")
    .map(Number)
    .reduce((total, count) => total + count, 0);
  return outfield === matchSize(format) - 1;
}

function lineRole(index: number, totalLines: number): PositionRole {
  if (index === 0) return "CB";
  if (index === totalLines - 1) return "ST";
  if (totalLines >= 4 && index === 1) return "DM";
  if (totalLines >= 4 && index === totalLines - 2) return "AM";
  return "CM";
}

export function presetSlots(formation: string, format: FootballFormat): PresetSlot[] {
  const size = matchSize(format);
  if (formation === "CUSTOM") {
    return Array.from({ length: size }, (_, index) => ({
      position: index === 0 ? "GK" : "ANY",
      x: index === 0 ? 50 : 15 + ((index - 1) % 4) * 23,
      y: index === 0 ? 90 : 68 - Math.floor((index - 1) / 4) * 22,
      isStarter: true,
      sortOrder: index,
    }));
  }

  const lines = formation
    .split("-")
    .map(Number)
    .filter((count) => Number.isFinite(count) && count > 0);
  const slots: PresetSlot[] = [{ position: "GK", x: 50, y: 90, isStarter: true, sortOrder: 0 }];
  const top = 68;
  const bottom = 18;
  lines.forEach((count, lineIndex) => {
    const y =
      lines.length === 1 ? 45 : top - ((top - bottom) * lineIndex) / Math.max(lines.length - 1, 1);
    const role = lineRole(lineIndex, lines.length);
    for (let playerIndex = 0; playerIndex < count; playerIndex += 1) {
      slots.push({
        position: role,
        x: ((playerIndex + 1) * 100) / (count + 1),
        y,
        isStarter: true,
        sortOrder: slots.length,
      });
    }
  });
  return slots.slice(0, size);
}
