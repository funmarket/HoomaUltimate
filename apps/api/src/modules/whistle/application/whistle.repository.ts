export type WhistleContextType =
  | "COMMUNITY"
  | "EVENT"
  | "ATHLETES"
  | "TEAM"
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

export interface WhistleRepository {
  createWithDailyQuota(input: {
    id: string;
    authorUserId: string;
    contextType: WhistleContextType;
    contextId: string;
    createdAt: Date;
    expiresAt: Date;
    timeZone: string;
    dailyLimit: number;
    notificationRecipientUserId?: string;
    notifyPublicParticipants?: boolean;
  }): Promise<(WhistleMetadataRecord & { quotaUsed: number; resetsAt: Date }) | null>;
  findActiveById(id: string, now: Date): Promise<WhistleMetadataRecord | null>;
  quota(
    userId: string,
    now: Date,
    timeZone?: string,
  ): Promise<{ used: number; resetsAt: Date; timeZone: string }>;
  listActive(
    contextType: WhistleContextType,
    contextId: string,
    now: Date,
    limit: number,
    cursor?: WhistleListCursor,
  ): Promise<WhistleMetadataRecord[]>;
}
