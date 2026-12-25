import type {
  ArenaOwnPassport,
  ArenaPassport,
  ArenaPassportUpdate,
} from "@hooma/contracts/arena-passport";
import { request, requestBinary, type HoomaTransport } from "../../http";

const mine = "/api/v1/arena/passport";

export function createArenaPassportApi(transport: HoomaTransport) {
  return {
    of: (username: string, signal: AbortSignal) =>
      request<ArenaPassport>(
        transport,
        `/api/public/v1/arena/athletes/${encodeURIComponent(username)}`,
        { signal, cache: "no-store" },
      ),
    mine: (signal: AbortSignal) =>
      request<ArenaOwnPassport>(transport, mine, { signal, cache: "no-store" }),
    save: (input: ArenaPassportUpdate) =>
      request<ArenaOwnPassport>(transport, mine, { method: "PUT", body: JSON.stringify(input) }),
    setPhoto: (file: File) =>
      requestBinary<ArenaOwnPassport>(transport, `${mine}/photo`, file, file.type, {
        method: "POST",
      }),
    removePhoto: () => request<ArenaOwnPassport>(transport, `${mine}/photo`, { method: "DELETE" }),
    addHighlight: (title: string, link: string, cover: File) =>
      requestBinary<ArenaOwnPassport>(
        transport,
        `${mine}/highlights?${new URLSearchParams({ title, link })}`,
        cover,
        cover.type,
        { method: "POST" },
      ),
    removeHighlight: (id: string) =>
      request<ArenaOwnPassport>(transport, `${mine}/highlights/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
  };
}

export type ArenaPassportApi = ReturnType<typeof createArenaPassportApi>;

const TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Why a picture cannot be sent, or null when it can. */
export function pictureProblem(file: File): string | null {
  if (!TYPES.includes(file.type)) return "Choose a JPEG, PNG or WebP picture.";
  return file.size > 5 * 1024 * 1024 ? "Choose a picture of at most 5 MB." : null;
}
