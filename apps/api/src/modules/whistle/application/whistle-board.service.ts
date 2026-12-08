import type {
  WhistleBoardCategory,
  WhistleBoardPage,
  WhistleBoardQuery,
} from "@hooma/contracts/whistle";
import { WhistleBoardError } from "../domain/whistle-board-error.js";
import type {
  WhistleContextType,
  WhistleListCursor,
  WhistleMetadataRecord,
} from "./whistle.repository.js";
import type { WhistleTransientStore } from "./whistle.store.js";

export type BoardContext = {
  readonly category: WhistleBoardCategory;
  readonly label: string;
  readonly canReply: boolean;
  readonly peerUsername?: string;
  readonly otherProfileId?: string;
};

export interface WhistleBoardReadRepository {
  listActivity(
    userId: string,
    now: Date,
    limit: number,
    contextTypes: WhistleContextType[],
    before?: WhistleListCursor,
  ): Promise<WhistleMetadataRecord[]>;
  contexts(
    userId: string,
    rows: readonly WhistleMetadataRecord[],
  ): Promise<Map<string, BoardContext>>;
  unreadNotices(
    userId: string,
    rows: readonly WhistleMetadataRecord[],
  ): Promise<Map<string, number>>;
}

export interface WhistleBoardCursor {
  encode(userId: string, value: WhistleListCursor): string;
  decode(userId: string, value: string): WhistleListCursor | null;
}

export function boardContextKey(
  row: Pick<WhistleMetadataRecord, "contextType" | "contextId">,
): string {
  return JSON.stringify([row.contextType, row.contextId]);
}

const categoryTypes: Record<WhistleBoardCategory, WhistleContextType[]> = {
  drive: ["RIDE", "RIDE_PARTICIPATION", "RIDE_REQUEST_RESPONSE"],
  play: ["EVENT"],
  watch: ["EVENT"],
  community: ["COMMUNITY"],
  athletes: ["ATHLETES"],
  direct: ["USER_DIRECT"],
  gamer: ["GAMER_DIRECT"],
};
const ALL_TYPES = [...new Set(Object.values(categoryTypes).flat())];
const READ_LIMIT = 60;
const PAGE_SIZE = 20;

export class WhistleBoardService {
  constructor(
    private readonly repository: WhistleBoardReadRepository,
    private readonly transientStore: WhistleTransientStore,
    private readonly cursor: WhistleBoardCursor,
  ) {}

  async list(userId: string, query: WhistleBoardQuery): Promise<WhistleBoardPage> {
    const before = query.cursor ? this.cursor.decode(userId, query.cursor) : undefined;
    if (before === null) throw new WhistleBoardError();
    const now = new Date();
    const search = query.search?.toLocaleLowerCase();
    const rows = await this.repository.listActivity(
      userId,
      now,
      READ_LIMIT + 1,
      query.category ? categoryTypes[query.category] : ALL_TYPES,
      before,
    );
    const batch = rows.slice(0, READ_LIMIT);
    const contexts = await this.repository.contexts(userId, batch);
    const candidates = batch.filter((row) => {
      const descriptor = contexts.get(boardContextKey(row));
      return (
        descriptor &&
        (!query.category || query.category === descriptor.category) &&
        (!search || descriptor.label.toLocaleLowerCase().includes(search))
      );
    });
    const bodies = candidates.length
      ? await this.transientStore.getBodies(candidates.map((row) => row.id))
      : new Map();
    const eligible = candidates.filter(
      (row) => bodies.has(row.id) && row.expiresAt.getTime() > Date.now(),
    );
    const page = eligible.slice(0, PAGE_SIZE);
    const last = eligible.length > PAGE_SIZE ? page.at(-1) : batch.at(-1);
    const unread = await this.repository.unreadNotices(userId, page);
    return {
      items: page.flatMap((row) => {
        const key = boardContextKey(row);
        const descriptor = contexts.get(key);
        if (!descriptor) return [];
        const unreadNotices = unread.get(key);
        return [
          {
            activityId: row.id,
            category: descriptor.category,
            label: descriptor.label,
            latestAt: row.createdAt.toISOString(),
            expiresAt: row.expiresAt.toISOString(),
            canReply: descriptor.canReply,
            ...(unreadNotices ? { unreadNotices } : {}),
          },
        ];
      }),
      nextCursor:
        last && (eligible.length > PAGE_SIZE || rows.length > READ_LIMIT)
          ? this.cursor.encode(userId, last)
          : null,
    };
  }

  async resolve(userId: string, row: WhistleMetadataRecord): Promise<BoardContext | undefined> {
    if (!ALL_TYPES.includes(row.contextType) || row.expiresAt.getTime() <= Date.now())
      return undefined;
    const contexts = await this.repository.contexts(userId, [row]);
    const descriptor = contexts.get(boardContextKey(row));
    if (!descriptor) return undefined;
    const bodies = await this.transientStore.getBodies([row.id]);
    return bodies.has(row.id) && row.expiresAt.getTime() > Date.now() ? descriptor : undefined;
  }
}
