/** Domain-owned eligibility projections used by the personal Board. */
export interface WhistleBoardReaders {
  readonly communities: {
    whistleContexts(
      userId: string,
      ids?: string[],
    ): Promise<{ community: { id: string; name: string } }[]>;
  };
  readonly athletes: {
    whistleContexts(
      userId: string,
      ids?: string[],
    ): Promise<{ athletesCommunity: { id: string; name: string } }[]>;
  };
  readonly events: {
    whistleContexts(
      userId: string,
      ids?: string[],
      publishedOnly?: boolean,
    ): Promise<{ id: string; title: string; type: "PLAY" | "WATCH" }[]>;
  };
  readonly users: {
    whistlePeers(
      ids: string[],
    ): Promise<{ userId: string; username: string; displayName: string }[]>;
  };
  readonly notifications: {
    countUnreadWhistleNotices(
      userId: string,
      contexts: {
        contextType: "USER_DIRECT" | "RIDE" | "RIDE_REQUEST_RESPONSE";
        contextId: string;
      }[],
    ): Promise<
      { contextType: string | null; contextId: string | null; _count: { _all: number } }[]
    >;
  };
  readonly gamers: {
    viewerProfileIds(userId: string): Promise<string[]>;
    eligiblePairs(
      userId: string,
      pairs: string[],
    ): Promise<{ pair: string; id: string; handle: string }[]>;
  };
  readonly rides: {
    legacy(userId: string, ids?: string[]): Promise<{ id: string; requesterUserId: string }[]>;
    participation(userId: string, ids?: string[]): Promise<{ id: string }[]>;
    response(userId: string, ids?: string[]): Promise<{ id: string }[]>;
  };
}
