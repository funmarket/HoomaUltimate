/**
 * Canonical Teams disciplinary policy. Team cards are independent of Identity moderation and Pitch warnings.
 * A Red Card suspends the player from the Team Room only; it never restricts squad selection,
 * match participation, check-in or any other HOOMA domain.
 */
export const TEAM_YELLOW_CARDS_PER_RED = 2;
export const TEAM_ROOM_SUSPENSION_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export function teamRoomSuspensionEndsAt(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + TEAM_ROOM_SUSPENSION_DAYS * DAY_MS);
}

/** Whether issuing one more Yellow Card completes a pair that produces a Red Card. */
export function yellowCompletesRed(openYellowCount: number): boolean {
  return openYellowCount + 1 >= TEAM_YELLOW_CARDS_PER_RED;
}

export function activeSuspensionEnd(
  reds: readonly { suspendedUntil: Date | null; voidedAt: Date | null }[],
  now: Date,
): Date | null {
  let latest: Date | null = null;
  for (const red of reds) {
    if (red.voidedAt || !red.suspendedUntil || red.suspendedUntil <= now) continue;
    if (!latest || red.suspendedUntil > latest) latest = red.suspendedUntil;
  }
  return latest;
}
