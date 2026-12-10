import { createHash, randomBytes } from "node:crypto";
import type { EventShareCreated, EventSharedGame } from "@hooma/contracts/events";
import { AppError } from "../../../http/errors/app-error.js";
import type { EventShareAccess, EventShareRepository } from "./event-share.repository.js";

export function hashEventShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Whether the viewer may manage the game (creator or community coach); owned by Events. */
export type EventShareManageCheck = (userId: string, access: EventShareAccess) => Promise<boolean>;

export class EventShareService {
  constructor(
    private readonly repository: EventShareRepository,
    private readonly canManage: EventShareManageCheck,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async createShare(userId: string, eventId: string): Promise<EventShareCreated> {
    await this.requireSharer(userId, eventId);
    const token = randomBytes(32).toString("base64url");
    await this.repository.create({ eventId, userId, tokenHash: hashEventShareToken(token) });
    return { token, path: `/events/shared/${token}` };
  }

  async revokeShare(userId: string, eventId: string): Promise<void> {
    await this.requireSharer(userId, eventId, { live: false });
    await this.repository.revoke(eventId, userId);
  }

  async getShareStatus(userId: string, eventId: string): Promise<{ active: boolean }> {
    await this.requireSharer(userId, eventId, { live: false });
    return { active: await this.repository.hasActive(eventId) };
  }

  async getSharedGame(token: string): Promise<EventSharedGame> {
    const game = await this.repository.findShared(hashEventShareToken(token), this.clock());
    if (!game) throw new AppError(404, "EVENT_SHARE_NOT_FOUND", "Shared game not found");
    return game;
  }

  /**
   * Organisers may share any Play game they manage. A confirmed participant may share an open
   * game only: an invite-only game's link is an organiser decision.
   */
  private async requireSharer(
    userId: string,
    eventId: string,
    options: { live: boolean } = { live: true },
  ): Promise<void> {
    const access = await this.repository.access(eventId, userId);
    if (!access || access.type !== "PLAY") {
      throw new AppError(404, "EVENT_NOT_FOUND", "Event not found");
    }
    const allowed =
      (await this.canManage(userId, access)) || (!access.inviteOnly && access.confirmedParticipant);
    if (!allowed) {
      throw new AppError(403, "EVENT_SHARE_FORBIDDEN", "You cannot share this game");
    }
    if (options.live && access.status !== "PUBLISHED") {
      throw new AppError(409, "EVENT_NOT_ACTIVE", "Only an upcoming game can be shared");
    }
  }
}
