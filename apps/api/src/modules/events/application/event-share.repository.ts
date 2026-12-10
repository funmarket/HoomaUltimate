import type { EventSharedGame } from "@hooma/contracts/events";

export interface EventShareAccess {
  readonly createdByUserId: string;
  readonly communityId: string | null;
  readonly type: "PLAY" | "WATCH";
  readonly status: "PUBLISHED" | "CANCELLED" | "COMPLETED";
  readonly inviteOnly: boolean;
  readonly confirmedParticipant: boolean;
}

export interface EventShareRepository {
  /** The facts the sharer's right to share depends on, or null when the game does not exist. */
  access(eventId: string, userId: string): Promise<EventShareAccess | null>;
  /** Replaces the game's active link with a new one (one active link per game). */
  create(input: { eventId: string; userId: string; tokenHash: string }): Promise<void>;
  revoke(eventId: string, userId: string): Promise<number>;
  hasActive(eventId: string): Promise<boolean>;
  findShared(tokenHash: string, now: Date): Promise<EventSharedGame | null>;
}
