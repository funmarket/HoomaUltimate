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

export type BoardPageCursor = {
  through: Date;
  before: WhistleListCursor;
  resume?: WhistleListCursor;
};

export interface WhistleBoardReadRepository {
  listActivity(
    userId: string,
    now: Date,
    through: Date,
    limit: number,
    contextTypes: WhistleContextType[],
    category?: WhistleBoardCategory,
    search?: string,
    cursor?: BoardPageCursor,
  ): Promise<{ rows: WhistleMetadataRecord[]; contexts: Map<string, BoardContext> }>;
  olderActivity(
    now: Date,
    requests: readonly { row: WhistleMetadataRecord; before: WhistleListCursor }[],
    limit: number,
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
  encode(userId: string, value: BoardPageCursor): string;
  decode(userId: string, value: string): BoardPageCursor | null;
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
const FALLBACK_LIMIT = 8;

export class WhistleBoardService {
  constructor(
    private readonly repository: WhistleBoardReadRepository,
    private readonly transientStore: WhistleTransientStore,
    private readonly cursor: WhistleBoardCursor,
  ) {}

  async list(userId: string, query: WhistleBoardQuery): Promise<WhistleBoardPage> {
    const cursor = query.cursor ? this.cursor.decode(userId, query.cursor) : undefined;
    if (cursor === null) throw new WhistleBoardError();
    const now = new Date();
    const through = cursor?.through ?? now;
    if (through.toISOString().slice(0, 10) !== now.toISOString().slice(0, 10))
      return { items: [], nextCursor: null };

    const { rows, contexts } = await this.repository.listActivity(
      userId,
      now,
      through,
      READ_LIMIT + 1,
      query.category ? categoryTypes[query.category] : ALL_TYPES,
      query.category,
      query.search?.toLocaleLowerCase(),
      cursor,
    );
    const batch = rows.slice(0, READ_LIMIT);
    const candidates = batch.filter((row) => contexts.has(boardContextKey(row)));
    if (!candidates.length) {
      const last = batch.at(-1);
      return {
        items: [],
        nextCursor:
          last && rows.length > READ_LIMIT
            ? this.cursor.encode(userId, { through, before: last })
            : null,
      };
    }
    const newestBodies = await this.transientStore.getBodies(candidates.map(({ id }) => id));
    const missing = candidates
      .filter((row) => !newestBodies.has(row.id))
      .map((row) => ({
        row,
        before: cursor?.before.id === row.id && cursor.resume ? cursor.resume : row,
      }));
    const older = await this.repository.olderActivity(now, missing, FALLBACK_LIMIT);
    const olderBodies = older.length
      ? await this.transientStore.getBodies(older.map(({ id }) => id))
      : new Map();
    const history = new Map<string, WhistleMetadataRecord[]>();
    for (const row of older) {
      const key = boardContextKey(row);
      const group = history.get(key);
      if (group) group.push(row);
      else history.set(key, [row]);
    }

    const page: { anchor: WhistleMetadataRecord; activity: WhistleMetadataRecord }[] = [];
    let next: BoardPageCursor | undefined;
    for (const [index, anchor] of batch.entries()) {
      if (!contexts.has(boardContextKey(anchor)) || anchor.expiresAt.getTime() <= Date.now())
        continue;
      const group = history.get(boardContextKey(anchor)) ?? [];
      const activity = newestBodies.has(anchor.id)
        ? anchor
        : group.find((row) => olderBodies.has(row.id) && row.expiresAt.getTime() > Date.now());
      if (activity) {
        page.push({ anchor, activity });
        if (page.length === PAGE_SIZE) {
          if (index < rows.length - 1) next = { through, before: anchor };
          break;
        }
      } else {
        // Resume this conversation before moving on, even after a long run of missing bodies.
        const oldest = group.at(-1);
        if (group.length === FALLBACK_LIMIT && oldest) {
          next = { through, before: anchor, resume: oldest };
          break;
        }
      }
    }
    const last = batch.at(-1);
    if (!next && last && rows.length > READ_LIMIT) next = { through, before: last };
    const unread = await this.repository.unreadNotices(
      userId,
      page.map(({ activity }) => activity),
    );
    return {
      items: page.flatMap(({ anchor, activity }) => {
        const key = boardContextKey(anchor);
        const descriptor = contexts.get(key);
        if (!descriptor || activity.expiresAt.getTime() <= Date.now()) return [];
        const unreadNotices = unread.get(key);
        return [
          {
            activityId: activity.id,
            category: descriptor.category,
            label: descriptor.label,
            latestAt: anchor.createdAt.toISOString(),
            expiresAt: activity.expiresAt.toISOString(),
            canReply: descriptor.canReply,
            ...(unreadNotices ? { unreadNotices } : {}),
          },
        ];
      }),
      nextCursor: next ? this.cursor.encode(userId, next) : null,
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
