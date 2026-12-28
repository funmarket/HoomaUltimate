/** What this phone answered when Arena first asked its age. Asked once, never per account. */
export type ArenaAgeAnswer = "16+" | "under";

const KEY = "hooma.arena.age";
// A browser that keeps nothing is still asked only once per visit.
let thisVisit: ArenaAgeAnswer | null = null;

export function readArenaAge(): ArenaAgeAnswer | null {
  try {
    const kept = window.localStorage.getItem(KEY);
    return kept === "16+" || kept === "under" ? kept : null;
  } catch {
    return thisVisit;
  }
}

export function keepArenaAge(answer: ArenaAgeAnswer) {
  thisVisit = answer;
  try {
    window.localStorage.setItem(KEY, answer);
  } catch {
    // Kept for this visit only.
  }
}
