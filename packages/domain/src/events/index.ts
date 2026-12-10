/** Reconfirmation (when the organiser enabled it) opens, and its reminder is sent, 24 hours before kickoff. */
export const EVENT_RECONFIRM_OPENS_BEFORE_MS = 24 * 60 * 60 * 1000;

export function eventReconfirmOpensAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - EVENT_RECONFIRM_OPENS_BEFORE_MS);
}
