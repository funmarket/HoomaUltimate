import { createHash } from "node:crypto";
import type { TournamentEntry } from "@hooma/contracts/tournaments";
import { TournamentError } from "./tournament-error.js";

/** The minimum an entry needs to take part in the draw; entries keep their registration order. */
export interface DrawEntry {
  readonly id: string;
  readonly status: TournamentEntry["status"];
  readonly createdAt: string;
}

/** The accepted field, in registration order: the order a draw without explicit seeding uses. */
export function acceptedField(entries: readonly DrawEntry[]): string[] {
  return entries
    .filter((entry) => entry.status === "ACCEPTED")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map((entry) => entry.id);
}

/**
 * The seed order must list every accepted entry exactly once. Shared by the draw preview and by start, so the
 * preview can never show a draw that start would refuse.
 */
export function validateSeedOrder(accepted: readonly string[], order: readonly string[]): void {
  if (
    order.length !== accepted.length ||
    new Set(order).size !== order.length ||
    !accepted.every((id) => order.includes(id))
  ) {
    throw new TournamentError(
      "TOURNAMENT_SEED_ORDER_INVALID",
      "The seed order must list every accepted entry exactly once",
    );
  }
}

/**
 * Identifies the exact draw a preview showed: the tournament, the accepted field (as a set) and the entries in seed
 * order. Accepting, withdrawing or reseeding after a preview changes it, so start can tell the draw is stale.
 */
export function drawFingerprint(
  tournamentId: string,
  acceptedEntryIds: readonly string[],
  seedOrderedEntryIds: readonly string[],
): string {
  return createHash("sha256")
    .update(JSON.stringify([tournamentId, [...acceptedEntryIds].sort(), seedOrderedEntryIds]))
    .digest("hex");
}

/** Refuses a start whose preview no longer describes the field; the organizer must preview again. */
export function assertDrawCurrent(
  tournamentId: string,
  acceptedEntryIds: readonly string[],
  seedOrderedEntryIds: readonly string[],
  previewedFingerprint: string | undefined,
): void {
  if (
    previewedFingerprint !== undefined &&
    previewedFingerprint !== drawFingerprint(tournamentId, acceptedEntryIds, seedOrderedEntryIds)
  ) {
    throw new TournamentError(
      "TOURNAMENT_DRAW_STALE",
      "The accepted teams or seeding changed after the draw was previewed. Preview the draw again.",
    );
  }
}
