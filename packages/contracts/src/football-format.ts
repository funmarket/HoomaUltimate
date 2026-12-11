import { z } from "zod";

export const footballFormatSchema = z.enum([
  "FIVE_V_FIVE",
  "SIX_V_SIX",
  "SEVEN_V_SEVEN",
  "EIGHT_V_EIGHT",
  "NINE_V_NINE",
  "TEN_V_TEN",
  "ELEVEN_V_ELEVEN",
]);

/** Every supported format, in display order. The one list for pickers and presets. */
export const FOOTBALL_FORMATS = footballFormatSchema.options;

export type FootballFormatInput = z.infer<typeof footballFormatSchema>;

export const FOOTBALL_FORMAT_PLAYER_COUNTS: Readonly<Record<FootballFormatInput, number>> = {
  FIVE_V_FIVE: 5,
  SIX_V_SIX: 6,
  SEVEN_V_SEVEN: 7,
  EIGHT_V_EIGHT: 8,
  NINE_V_NINE: 9,
  TEN_V_TEN: 10,
  ELEVEN_V_ELEVEN: 11,
};

/** Player-facing label, e.g. "7 v 7". */
export function footballFormatLabel(format: FootballFormatInput): string {
  const players = FOOTBALL_FORMAT_PLAYER_COUNTS[format];
  return `${players} v ${players}`;
}
