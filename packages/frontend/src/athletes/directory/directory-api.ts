import type { ArenaPassportList, ArenaPassportListQuery } from "@hooma/contracts/arena-passport";
import { request, type HoomaTransport } from "../../http";

const base = "/api/public/v1/arena/passports";

export type DirectoryFilters = Omit<ArenaPassportListQuery, "cursor">;

export function createDirectoryApi(transport: HoomaTransport) {
  return {
    list: (filters: DirectoryFilters, cursor: string | null, signal: AbortSignal) => {
      const query = new URLSearchParams(
        Object.entries({ ...filters, cursor }).filter((entry): entry is [string, string] =>
          Boolean(entry[1]),
        ),
      ).toString();
      return request<ArenaPassportList>(transport, query ? `${base}?${query}` : base, {
        signal,
        cache: "no-store",
      });
    },
    /** Which of these members have a Passport to open. */
    published: (usernames: readonly string[], signal: AbortSignal) =>
      request<{ usernames: string[] }>(
        transport,
        `${base}/published?${new URLSearchParams({ usernames: usernames.join(",") })}`,
        { signal, cache: "no-store" },
      ),
  };
}
