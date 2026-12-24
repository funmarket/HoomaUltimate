import { createHash, randomBytes } from "node:crypto";
import type { RefereeInvitePreview } from "@hooma/contracts/officiating";
import { OfficiatingError } from "../domain/officiating-error.js";
import { writeRefereeAppointment } from "./referee-board.service.js";
import type { RefereeBoardStore, RefereeInviteRow } from "./referee-board.store.js";

export interface RefereeInviteReader {
  find(inviteId: string): Promise<RefereeInviteRow | null>;
  openForEvent(eventId: string): Promise<RefereeInviteRow | null>;
  organizes(eventId: string, userId: string): Promise<boolean>;
  addTokenHash(inviteId: string, hash: string): Promise<void>;
}

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** The invitation is for one game and ends at its kickoff. */
function live(invite: RefereeInviteRow, now: Date): boolean {
  return !invite.revokedAt && !invite.kickedOffAt && now < invite.startsAt;
}

const unavailable = () =>
  new OfficiatingError("OFFICIATING_INVITE_UNAVAILABLE", "This referee invitation has ended");

/**
 * Invitations to referee a Play game for a handle with no account yet. Like event share links, only token hashes are
 * stored; each copy issues a new token and earlier ones keep working until the invite ends.
 */
export class RefereeInviteService {
  constructor(
    private readonly store: RefereeBoardStore,
    private readonly reader: RefereeInviteReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async resolve(token: string): Promise<RefereeInviteRow | null> {
    const invite = await this.reader.find(token.split(".")[0] ?? "");
    return invite?.tokenHashes.includes(hashOf(token)) ? invite : null;
  }

  private async openInvite(userId: string, eventId: string) {
    if (!(await this.reader.organizes(eventId, userId))) {
      throw new OfficiatingError(
        "OFFICIATING_FORBIDDEN",
        "Only the organizer may copy the referee invite",
      );
    }
    const invite = await this.reader.openForEvent(eventId);
    return invite && live(invite, this.now()) ? invite : null;
  }

  /** Organizer only. Null when there is nothing left to share. */
  async status(userId: string, eventId: string) {
    const invite = await this.openInvite(userId, eventId);
    return { invite: invite ? { handle: invite.handle } : null };
  }

  /** Organizer only: a fresh link for the open invite. */
  async issueLink(userId: string, eventId: string): Promise<{ path: string }> {
    const invite = await this.openInvite(userId, eventId);
    if (!invite) throw unavailable();
    const token = `${invite.id}.${randomBytes(32).toString("base64url")}`;
    await this.reader.addTokenHash(invite.id, hashOf(token));
    // The token sits in the fragment, which browsers never send to a server or a log.
    return { path: `/referee-invite#${token}` };
  }

  /** Public: the invited handle and whether the link still works. No match details. */
  async preview(token: string): Promise<RefereeInvitePreview> {
    const invite = await this.resolve(token);
    if (!invite || invite.revokedAt) return { status: "UNAVAILABLE" };
    // A claimed invite still asks its claimant to sign in; the claim itself decides whether it resumes.
    if (invite.claimedByUserId) return { status: "CLAIMED", handle: invite.handle };
    if (!live(invite, this.now())) return { status: "UNAVAILABLE" };
    return { status: "OPEN", handle: invite.handle };
  }

  /** Creates the normal pending appointment for the account holding the exact handle; repeating resumes it. */
  async claim(userId: string, token: string): Promise<{ eventId: string }> {
    const found = await this.resolve(token);
    if (!found) throw unavailable();
    const { eventId } = found;
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(eventId, eventId).catch(() => {
        throw unavailable();
      });
      // Read again under the fixture lock: claim, replacement and revoke are serialized by it.
      const invite = await tx.findRefereeInvite(found.id);
      if (!invite) throw unavailable();
      if (invite.claimedByUserId) {
        const open = await tx.openAssignment(board.id);
        if (invite.claimedByUserId === userId && open?.officialUserId === userId) return;
        throw unavailable();
      }
      const now = this.now();
      if (!live(invite, now) || !(await tx.isFixtureOrganizer(eventId, invite.createdByUserId)))
        throw unavailable();
      if ((await tx.officialByUsername(invite.handle)) !== userId) {
        throw new OfficiatingError(
          "OFFICIATING_INVITE_WRONG_ACCOUNT",
          `This invitation is for @${invite.handle}`,
        );
      }
      await tx.claimRefereeInvite(invite.id, userId, now);
      // The shared appointment transition checks eligibility; a refusal rolls the claim back.
      await writeRefereeAppointment(
        tx,
        board,
        invite.createdByUserId,
        { mode: "USERNAME", username: invite.handle, expectedRevision: board.revision },
        now,
      );
    });
    return { eventId };
  }
}
