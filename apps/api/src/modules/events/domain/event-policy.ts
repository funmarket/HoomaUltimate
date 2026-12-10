export const EVENT_CHAT_OPEN_BEFORE_MS = 6 * 60 * 60 * 1000;
export const EVENT_CHAT_CLOSE_AFTER_MS = 6 * 60 * 60 * 1000;
export const EVENT_CHECK_IN_OPEN_BEFORE_MS = 60 * 60 * 1000;

export function eventChatWindow(
  startsAt: Date,
  endsAt: Date | null,
): { opensAt: Date; closesAt: Date } {
  return {
    opensAt: new Date(startsAt.getTime() - EVENT_CHAT_OPEN_BEFORE_MS),
    closesAt: new Date((endsAt ?? startsAt).getTime() + EVENT_CHAT_CLOSE_AFTER_MS),
  };
}

/** Organisers may record a no-show for 24 hours after the game ends (start when no end is set). */
export const EVENT_NO_SHOW_WINDOW_MS = 24 * 60 * 60 * 1000;

export function eventNoShowWindow(
  startsAt: Date,
  endsAt: Date | null,
): { opensAt: Date; closesAt: Date } {
  const opensAt = endsAt ?? startsAt;
  return { opensAt, closesAt: new Date(opensAt.getTime() + EVENT_NO_SHOW_WINDOW_MS) };
}

/** Reconfirmation (when the organiser enabled it) opens 24 hours before kickoff. */
export const EVENT_RECONFIRM_OPENS_BEFORE_MS = 24 * 60 * 60 * 1000;

export function eventReconfirmOpensAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - EVENT_RECONFIRM_OPENS_BEFORE_MS);
}

export function eventCheckInOpensAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - EVENT_CHECK_IN_OPEN_BEFORE_MS);
}

export function assertFreeEvent(entryFeeMinor: number | bigint): void {
  if (BigInt(entryFeeMinor) > 0n) {
    throw new Error("EVENT_PAYMENTS_NOT_ENABLED");
  }
}
