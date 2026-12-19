import type { WhistleQuotaScope } from "../domain/ordinary-whistle-quota.js";

export type WhistleContextType =
  | "COMMUNITY"
  | "EVENT"
  | "ATHLETES"
  | "TEAM"
  | "TEAM_GAME"
  | "RIDE"
  | "RIDE_PARTICIPATION"
  | "RIDE_REQUEST_RESPONSE"
  | "ULTRAS"
  | "GAMER_SQUAD"
  | "GAMER_DIRECT"
  | "USER_DIRECT";

export type WhistleAuthorPresentation = {
  displayName: string;
  username: string;
  photoUrl: string | null;
};

export type WhistleMetadataRecord = {
  id: string;
  authorUserId: string;
  contextType: WhistleContextType;
  contextId: string;
  createdAt: Date;
  expiresAt: Date;
  author?: { presentation: WhistleAuthorPresentation | null };
};

export type WhistleListCursor = {
  createdAt: Date;
  id: string;
};

export type WhistleMetadataInsert = Pick<
  WhistleMetadataRecord,
  "id" | "authorUserId" | "contextType" | "contextId" | "createdAt" | "expiresAt"
>;

export interface WhistleRepository {
  createWithDailyQuota(
    input: WhistleMetadataInsert & {
      timeZone: string;
      dailyLimit: number;
      quotaScope?: WhistleQuotaScope;
      notificationRecipientUserId?: string;
      notifyPublicParticipants?: boolean;
    },
  ): Promise<(WhistleMetadataRecord & { quotaUsed: number; resetsAt: Date }) | null>;
  createMatchMessage(input: WhistleMetadataInsert): Promise<WhistleMetadataRecord>;
  extendMatchMessages(
    gameId: string,
    closesAt: Date,
    extendBodies: (ids: readonly string[]) => Promise<readonly string[]>,
  ): Promise<void>;
  findActiveById(id: string, now: Date): Promise<WhistleMetadataRecord | null>;
  quota(
    userId: string,
    now: Date,
    timeZone?: string,
  ): Promise<{
    used: number;
    resetsAt: Date;
    timeZone: string;
    groupUsed?: number;
    privateUsed?: number;
    scopeResetsAt?: Date | null;
  }>;
  listActive(
    contextType: WhistleContextType,
    contextId: string,
    now: Date,
    limit: number,
    cursor?: WhistleListCursor,
  ): Promise<WhistleMetadataRecord[]>;
}
