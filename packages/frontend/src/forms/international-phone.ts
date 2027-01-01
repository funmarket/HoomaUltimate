import { PHONE_CALLING_CODES } from "./phone-calling-codes";

/** The national prefix dialled inside a country and left out after its calling code. */
const TRUNK_PREFIXES: Readonly<Record<string, string>> = {
  BY: "80",
  HU: "06",
  KZ: "8",
  LT: "8",
  RU: "8",
};
/** Numbering plans where a leading 0 is part of the international number. */
const KEEPS_LEADING_ZERO = new Set(["CG", "CI", "GA", "IT", "SM", "VA"]);

function withoutTrunk(region: string, national: string) {
  if (KEEPS_LEADING_ZERO.has(region)) return national;
  const calling = PHONE_CALLING_CODES[region];
  const trunk = TRUNK_PREFIXES[region] ?? (calling === 1 ? "1" : "0");
  return national.startsWith(trunk) ? national.slice(trunk.length) : national;
}

/**
 * The international form of what was typed for a chosen country: "06 12 34 56 78" in France is
 * +33612345678. A number typed with its own + code keeps that code.
 */
export function internationalPhone(region: string, typed: string): string {
  const clean = typed.replace(/[ .()-]/g, "");
  const calling = PHONE_CALLING_CODES[region];
  if (!clean || !calling) return clean.startsWith("+") ? clean : "";
  if (!clean.startsWith("+")) return `+${calling}${withoutTrunk(region, clean)}`;
  const code = `+${calling}`;
  if (!clean.startsWith(code)) return clean;
  const national = clean.slice(code.length);
  // "+33 (0)6…" repeats the trunk prefix; a +1 number has no such habit.
  return calling === 1 ? clean : code + withoutTrunk(region, national);
}
